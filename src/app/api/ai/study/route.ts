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
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured.' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const adminDb = getAdminDb();
    const actor = await requireActor(req);
    const { prompt, courseId, materialId, mode, outputLanguage } = await req.json();

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Question or topic cannot be empty.' }, { status: 400 });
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

    const langRule =
      outputLanguage === 'bn'
        ? 'Write the complete response clearly in natural academic Bangla.'
        : outputLanguage === 'mix'
        ? 'BILINGUAL MIX MODE: Write core academic definitions, exam-ready headings, and key formulas in crisp English, AND immediately explain each point simply in conversational Bangla right underneath so students understand effortlessly.'
        : 'Write the complete response in clear academic English.';

    const isGame = mode === 'game_quiz';

    const systemInstruction = isGame
      ? `
You are FinSpace Interactive Study Game Master.
Course Context: ${courseTitle}
Language Rule: ${langRule}
Generate exactly 5 engaging multiple-choice questions on the requested topic as a STRICT JSON array (no markdown fences, no extra prose).
Each object must follow this exact schema:
[{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"Short clear explanation"}]
`.trim()
      : `
You are FinSpace AI Study Assistant for university students.
Course Context: ${courseTitle}
Task Mode: ${mode ?? 'ask'}
Language Rule: ${langRule}

STRICT FORMATTING RULES:
1. Structure EVERY response cleanly using Markdown:
   - Use "## Heading" for main sections.
   - Use numbered steps ("1. ...", "2. ...", "3. ...") for step-by-step explanations or solutions.
   - Use bullet points ("- **Key Term:** explanation") for key takeaways.
   - Put key formulas or exam tips in a blockquote line starting with "> ".
   - Wrap formulas in backticks like \`FV = PV × (1 + r)^n\`.
2. Prioritize Teacher-Uploaded Material Context when provided, and NEVER invent file names or page numbers.
`.trim();

    const fullUserPrompt = teacherContext
      ? `TEACHER-UPLOADED MATERIAL CONTEXT:\n${teacherContext}\n\nSTUDENT REQUEST:\n${prompt}`
      : `STUDENT REQUEST:\n${prompt}`;

    let rawText = '';
    let lastErr: unknown = null;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: fullUserPrompt,
          config: { systemInstruction },
        });
        rawText = response.text ?? '';
        if (rawText) break;
      } catch (err: unknown) {
        lastErr = err;
      }
    }

    if (!rawText) {
      throw lastErr instanceof Error ? lastErr : new Error('Unable to generate response.');
    }

    if (isGame) {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const quiz = JSON.parse(cleaned);
      await adminDb.collection('ai_history').add({
        userId: actor.uid,
        courseId: courseId ?? null,
        mode: 'game_quiz',
        prompt: prompt.trim(),
        answer: `Interactive Quiz Game (${Array.isArray(quiz) ? quiz.length : 5} Questions)`,
        sourcesUsed: availableSources,
        createdAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ quiz, sourcesUsed: availableSources });
    }

    await adminDb.collection('ai_history').add({
      userId: actor.uid,
      courseId: courseId ?? null,
      materialId: materialId ?? null,
      mode: mode ?? 'ask',
      prompt: prompt.trim(),
      answer: rawText,
      sourcesUsed: availableSources,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ answer: rawText, sourcesUsed: availableSources });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'FinSpace AI error.';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 500 });
  }
}
