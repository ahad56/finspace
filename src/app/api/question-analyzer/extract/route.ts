import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const EXTRACT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function toDirectDriveUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('drive.google.com')) {
      const idParam = u.searchParams.get('id');
      if (idParam) {
        return 'https://drive.google.com/uc?export=download&id=' + idParam;
      }
      const parts = u.pathname.split('/');
      const dIndex = parts.indexOf('d');
      if (dIndex !== -1 && parts[dIndex + 1]) {
        return 'https://drive.google.com/uc?export=download&id=' + parts[dIndex + 1];
      }
    }
  } catch {
    // ignore invalid URL
  }
  return rawUrl;
}

async function runGeminiOcr(base64Data: string, mimeType: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured.');
  const ai = new GoogleGenAI({ apiKey });

  const instruction =
    'Extract ALL readable academic text, questions, chapters, tables, and mathematical equations accurately. Separate pages clearly using markers like "=== PAGE 1 ===", "=== PAGE 2 ===". Do NOT summarize or omit questions.';

  let lastErr: unknown = null;
  for (const model of EXTRACT_MODELS) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { data: base64Data, mimeType } },
              { text: instruction },
            ],
          },
        ],
      });
      if (res.text?.trim()) return res.text.trim();
    } catch (err: unknown) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Document OCR extraction failed.');
}

export async function POST(req: NextRequest) {
  try {
    await requireActor(req);
    const adminDb = getAdminDb();
    const { mode, materialId, fileName, mimeType, fileBase64 } = await req.json();

    if (mode === 'existing') {
      if (!materialId) {
        return NextResponse.json({ error: 'materialId is required.' }, { status: 400 });
      }
      const matRef = adminDb.doc('materials/' + materialId);
      const matSnap = await matRef.get();
      if (!matSnap.exists) {
        return NextResponse.json({ error: 'Material not found.' }, { status: 404 });
      }

      const mat = matSnap.data()!;
      const textRef = adminDb.doc('materials_text/' + materialId);
      const textSnap = await textRef.get();

      if (textSnap.exists) {
        const pages = (textSnap.data()!.pages ?? []) as { pageNumber: number; text: string }[];
        const combined = pages.map((p) => '[Page ' + p.pageNumber + ']\n' + p.text).join('\n\n');
        return NextResponse.json({
          title: mat.title,
          category: mat.category || 'material',
          pageCount: pages.length,
          text: combined,
        });
      }

      if (!mat.externalUrl) {
        return NextResponse.json(
          { error: '"' + mat.title + '" has no extracted text or downloadable link.' },
          { status: 422 }
        );
      }

      const directUrl = toDirectDriveUrl(mat.externalUrl);
      const fetchRes = await fetch(directUrl, { redirect: 'follow' });
      const cType = (fetchRes.headers.get('content-type') || '').toLowerCase();

      if (!fetchRes.ok || cType.includes('text/html')) {
        return NextResponse.json(
          {
            error:
              'Cannot read "' +
              mat.title +
              '" directly (Drive link may be private or preview-only). Set sharing to "Anyone with the link" or upload the PDF directly.',
          },
          { status: 422 }
        );
      }

      const buf = Buffer.from(await fetchRes.arrayBuffer());
      if (buf.byteLength > 10 * 1024 * 1024) {
        return NextResponse.json(
          { error: '"' + mat.title + '" exceeds 10 MB free-tier extraction limit.' },
          { status: 413 }
        );
      }

      const safeMime = cType.includes('image/') ? cType.split(';')[0] : 'application/pdf';
      const extracted = cType.includes('text/plain')
        ? buf.toString('utf-8')
        : await runGeminiOcr(buf.toString('base64'), safeMime);

      const safeText = extracted.slice(0, 350000);
      const pages: { pageNumber: number; text: string }[] = [];
      for (let i = 0; i < safeText.length; i += 2400) {
        pages.push({ pageNumber: pages.length + 1, text: safeText.slice(i, i + 2400) });
      }

      if (pages.length > 0) {
        await textRef.set({
          materialId,
          courseId: mat.courseId,
          semesterId: mat.semesterId,
          pages,
          indexedAt: FieldValue.serverTimestamp(),
        });
        await matRef.update({ extractionStatus: 'indexed', pageCount: pages.length });
      }

      return NextResponse.json({
        title: mat.title,
        category: mat.category || 'material',
        pageCount: pages.length,
        text: pages.map((p) => '[Page ' + p.pageNumber + ']\n' + p.text).join('\n\n'),
      });
    }

    if (mode === 'upload') {
      if (!fileBase64 || !fileName) {
        return NextResponse.json({ error: 'File name and content required.' }, { status: 400 });
      }
      const buf = Buffer.from(fileBase64, 'base64');
      if (buf.byteLength > 3.2 * 1024 * 1024) {
        return NextResponse.json(
          {
            error:
              '"' +
              fileName +
              '" exceeds the 3 MB direct upload limit on free hosting. Use a Public Google Drive link in Materials instead.',
          },
          { status: 413 }
        );
      }

      const safeMime = mimeType || 'application/pdf';
      const extracted =
        safeMime === 'text/plain'
          ? buf.toString('utf-8')
          : await runGeminiOcr(fileBase64, safeMime);

      if (!extracted.trim()) {
        return NextResponse.json(
          { error: 'No readable text could be extracted from "' + fileName + '".' },
          { status: 422 }
        );
      }

      const pageMatches = extracted.match(/===\s*PAGE\s+\d+\s*===/gi);
      const pageCount = pageMatches
        ? pageMatches.length
        : Math.max(1, Math.ceil(extracted.length / 2400));

      return NextResponse.json({
        title: fileName,
        pageCount,
        text: extracted.slice(0, 120000),
      });
    }

    return NextResponse.json({ error: 'Invalid extraction mode.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Extraction failed.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
