import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured on the server.' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const adminDb = getAdminDb();
    const actor = await requireActor(req);
    const { prompt, courseId, materialId, mode, outputLanguage } = await req.json();

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Question cannot be empty.' }, { status: 400 });
    }

    let courseTitle = 'General Academic Context';
    if (courseId) {
      const cSnap = await adminDb.doc(`courses/${courseId}`).get();
      if (cSnap.exists) courseTitle = `${cSnap.data()!.code} — ${cSnap.data()!.title}`;
    }

    let teacherContext = '';
    const availableSources: string[] = [];

    if (materialId) {
      const matSnap = await adminDb.doc(`materials/${materialId}`).get();
      const textSnap = await adminDb.doc(`materials_text/${materialId}`).get();
      if (matSnap.exists && matSnap.data()!.extractionStatus === 'failed') {
        return NextResponse.json(
          { error: `Document extraction failed for "${matSnap.data()!.title}".` },
          { status: 422 }
        );
      }
      if (matSnap.exists && textSnap.exists) {
        const title = matSnap.data()!.title;
        availableSources.push(title);
        const pages = (textSnap.data()!.pages ?? []) as { pageNumber: number; text: string }[];
        teacherContext = pages
          .slice(0, 12)
          .map((p) => `[Source: ${title} | Page ${p.pageNumber}]\n${p.text}`)
          .join('\n\n');
      }
    }

    const systemInstruction = `
You are FinSpace AI Study Assistant for university students.
Course Context: ${courseTitle}
Task Mode: ${mode ?? 'ask'}
Output Language: ${outputLanguage === 'bn' ? 'Bangla (with clear academic terms)' : 'English'}

RULES:
1. Prioritize Teacher-Uploaded Material Context when provided.
2. Separate "From Teacher-Uploaded Materials" from "Supplementary General Knowledge".
3. NEVER invent file names, sources, or page numbers.
`.trim();

    const fullUserPrompt = teacherContext
      ? `TEACHER-UPLOADED MATERIAL CONTEXT:\n${teacherContext}\n\nSTUDENT REQUEST:\n${prompt}`
      : `STUDENT REQUEST:\n${prompt}`;

    let answer = '';
    let lastErr: unknown = null;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: fullUserPrompt,
          config: { systemInstruction },
        });
        answer = response.text ?? '';
        if (answer) break;
      } catch (err: unknown) {
        lastErr = err;
      }
    }

    if (!answer) {
      throw lastErr instanceof Error ? lastErr : new Error('Unable to generate a response.');
    }

    await adminDb.collection('ai_history').add({
      userId: actor.uid,
      courseId: courseId ?? null,
      materialId: materialId ?? null,
      mode: mode ?? 'ask',
      prompt: prompt.trim(),
      answer,
      sourcesUsed: availableSources,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ answer, sourcesUsed: availableSources });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'FinSpace AI error.';
    const status = msg === 'UNAUTHORIZED' ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
