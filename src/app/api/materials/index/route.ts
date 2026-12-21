import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const EXTRACT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function toDirectDownloadUrl(rawUrl: string): string {
  const driveMatch =
    rawUrl.match(/drive\.google\.com\/file\/d\/([^/]+)/i) ||
    rawUrl.match(/drive\.google\.com\/open\?id=([^&]+)/i) ||
    rawUrl.match(/drive\.google\.com\/uc\?.*id=([^&]+)/i);
  if (driveMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return rawUrl;
}

function splitTextIntoPages(text: string, charsPerPage = 2400): { pageNumber: number; text: string }[] {
  const clean = text.trim();
  if (!clean) return [];

  // Check if Gemini returned explicit === PAGE N === markers
  const markerParts = clean.split(/===\s*PAGE\s+(\d+)\s*===/i);
  if (markerParts.length >= 3) {
    const pages: { pageNumber: number; text: string }[] = [];
    for (let i = 1; i < markerParts.length; i += 2) {
      const pageNum = Number(markerParts[i]) || pages.length + 1;
      const body = (markerParts[i + 1] ?? '').trim();
      if (body) pages.push({ pageNumber: pageNum, text: body });
    }
    if (pages.length > 0) return pages;
  }

  const pages: { pageNumber: number; text: string }[] = [];
  for (let i = 0; i < clean.length; i += charsPerPage) {
    pages.push({
      pageNumber: pages.length + 1,
      text: clean.slice(i, i + charsPerPage),
    });
  }
  return pages;
}

async function extractWithGemini(base64Data: string, mimeType: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing on server.');
  const ai = new GoogleGenAI({ apiKey });

  const prompt =
    'Extract ALL readable academic text, definitions, formulas, and tables accurately from this document/image. Separate pages clearly using markers like "=== PAGE 1 ===", "=== PAGE 2 ===" where pages exist. Do NOT summarize—preserve original wording.';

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
              { text: prompt },
            ],
          },
        ],
      });
      if (res.text?.trim()) return res.text.trim();
    } catch (err: unknown) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Text extraction failed.');
}

export async function POST(req: NextRequest) {
  let materialIdForError = '';
  try {
    const actor = await requireActor(req, 'materials.upload');
    const adminDb = getAdminDb();

    const { materialId, sourceMode, url, fileBase64, mimeType, rawText } = await req.json();
    materialIdForError = materialId || '';

    if (!materialId) {
      return NextResponse.json({ error: 'materialId is required.' }, { status: 400 });
    }

    const matRef = adminDb.doc(`materials/${materialId}`);
    const matSnap = await matRef.get();
    if (!matSnap.exists) {
      return NextResponse.json({ error: 'Material not found.' }, { status: 404 });
    }

    const mat = matSnap.data()!;
    if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(mat.semesterId)) {
      return NextResponse.json({ error: 'Forbidden semester.' }, { status: 403 });
    }

    let extractedText = '';

    if (sourceMode === 'text') {
      if (!rawText?.trim()) {
        return NextResponse.json({ error: 'Please paste text to index.' }, { status: 400 });
      }
      extractedText = rawText.trim();
    } else if (sourceMode === 'file') {
      if (!fileBase64 || !mimeType) {
        return NextResponse.json({ error: 'File data and mimeType required.' }, { status: 400 });
      }
      if (mimeType === 'text/plain') {
        extractedText = Buffer.from(fileBase64, 'base64').toString('utf-8');
      } else {
        extractedText = await extractWithGemini(fileBase64, mimeType);
      }
    } else if (sourceMode === 'url') {
      const targetUrl = toDirectDownloadUrl((url || mat.externalUrl || '').trim());
      if (!targetUrl) {
        return NextResponse.json({ error: 'No URL provided for extraction.' }, { status: 400 });
      }
      const fetchRes = await fetch(targetUrl, { redirect: 'follow' });
      if (!fetchRes.ok) {
        throw new Error(`Could not fetch file (HTTP ${fetchRes.status}). Make sure Google Drive sharing is "Anyone with the link".`);
      }
      const cType = (fetchRes.headers.get('content-type') || '').toLowerCase();
      if (cType.includes('text/html')) {
        throw new Error('Link returned an HTML login/preview page instead of a PDF. Set Google Drive access to "Anyone with the link" or upload/paste the file directly.');
      }

      const buf = Buffer.from(await fetchRes.arrayBuffer());
      if (buf.byteLength > 12 * 1024 * 1024) {
        throw new Error('Remote PDF exceeds 12 MB free extraction limit. Please paste key chapters instead.');
      }

      if (cType.includes('text/plain')) {
        extractedText = buf.toString('utf-8');
      } else {
        const safeMime = cType.includes('image/') ? cType.split(';')[0] : 'application/pdf';
        extractedText = await extractWithGemini(buf.toString('base64'), safeMime);
      }
    } else {
      return NextResponse.json({ error: 'Invalid sourceMode.' }, { status: 400 });
    }

    // Cap safely under Firestore 1 MiB document size
    const safeText = extractedText.slice(0, 350000);
    const pages = splitTextIntoPages(safeText);

    if (pages.length === 0) {
      throw new Error('No readable text could be extracted from this material.');
    }

    await adminDb.doc(`materials_text/${materialId}`).set({
      materialId,
      courseId: mat.courseId,
      semesterId: mat.semesterId,
      pages,
      indexedAt: FieldValue.serverTimestamp(),
    });

    await matRef.update({
      extractionStatus: 'indexed',
      extractionError: FieldValue.delete(),
      pageCount: pages.length,
    });

    return NextResponse.json({ ok: true, pageCount: pages.length });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Indexing failed.';
    if (materialIdForError) {
      try {
        await getAdminDb().doc(`materials/${materialIdForError}`).update({
          extractionStatus: 'failed',
          extractionError: msg,
        });
      } catch {
        // ignore secondary error
      }
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
