import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const CANDIDATE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function extractJson(raw: string): unknown {
  const stripped = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(stripped);
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured.' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const adminDb = getAdminDb();
    const actor = await requireActor(req);
    const { prompt, courseId, materialId, mode, outputLanguage, userSolution, casePrompt } =
      await req.json();

    if (!prompt?.trim() && mode !== 'evaluate_case') {
      return NextResponse.json({ error: 'Topic or question cannot be empty.' }, { status: 400 });
    }

    let courseTitle = 'General University Context';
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

    const isEli10 = mode === 'eli10';

    const langRule = isEli10
      ? `ELI10 LANGUAGE RULE (STRICT):
1. All teaching parts ("title", "analogy", "summary", "diagram", "steps", "takeaways", "examTip") MUST be written in super simple, everyday, child-friendly Bangla (বাংলা) — exactly like teaching a Class 2 or Class 3 student! Do NOT put English jargon or bracketed English words inside these Bangla explanation sections.
2. ONLY "examAnswer.english" MUST be written strictly in pure, formal, academic ENGLISH (no Bangla words inside "examAnswer.english").
3. Set "examAnswer.difficultWords" to [].`
      : outputLanguage === 'bn'
      ? `STRICT BANGLA ONLY RULE: Write ALL explanation sections (title, summary, analogy, diagram, steps, takeaways, examTip) in clear natural Bengali (বাংলা ভাষা). Only mathematical symbols and examAnswer.english use English.`
      : outputLanguage === 'mix'
      ? `STRICT BILINGUAL MIX RULE:
1. For "analogy", "summary", "diagram", "steps", "takeaways", and "examTip": Explain clearly in natural Bangla (বাংলা), keeping essential technical terms in English inside brackets.
2. For "examAnswer.english": Write a clean, formal 3-5 sentence exam-ready answer strictly in academic English.
3. For "examAnswer.difficultWords": Give 4-5 hard English words from the exam answer with simple Bangla meanings.`
      : `Write all content clearly in standard academic English.`;

    const langReminderTag = isEli10
      ? '[CRITICAL: Explain like talking to a Class 2-3 child in super simple বাংলা with ৳1000/৳100 everyday examples! Then give pure ENGLISH ONLY in examAnswer.english!]'
      : outputLanguage === 'bn'
      ? '[Respond in natural বাংলা script]'
      : outputLanguage === 'mix'
      ? '[Explain in বাংলা + technical terms, plus English examAnswer]'
      : '[Respond in English]';

    let systemInstruction = '';
    let userContent = '';

    if (mode === 'game_lab') {
      systemInstruction = `
You are FinSpace Interactive Concept Lab Architect. Do NOT create multiple-choice (MCQ) quizzes.
Course Context: ${courseTitle}
${langRule}

Create a 3-stage thoughtful, theory & mathematical interactive learning game on the requested topic.
Return ONLY a valid JSON object matching this EXACT schema (no markdown fences):
{
  "conceptTitle": "Topic Name",
  "coreInsight": "1-2 sentence intuition behind this concept",
  "stage1_sequence": {
    "instruction": "Arrange these steps in the correct logical/mathematical order",
    "correctSteps": ["Step 1 text", "Step 2 text", "Step 3 text", "Step 4 text"],
    "whyItMatters": "Explanation of why this logical chain works"
  },
  "stage2_simulator": {
    "title": "Interactive Simulator Title",
    "missionText": "Specific numerical/conceptual target goal for the student to achieve using the sliders",
    "formula": "pv * (1 + r / 100) ^ n",
    "outputLabel": "Future Value (FV)",
    "outputUnit": "৳",
    "targetMin": 15000,
    "targetMax": 25000,
    "variables": [
      { "key": "pv", "label": "Present Value (PV)", "min": 1000, "max": 20000, "step": 500, "defaultVal": 5000, "unit": "৳" },
      { "key": "r", "label": "Rate (r%)", "min": 2, "max": 20, "step": 1, "defaultVal": 8, "unit": "%" },
      { "key": "n", "label": "Years (n)", "min": 1, "max": 15, "step": 1, "defaultVal": 5, "unit": "yr" }
    ],
    "insight": "How changing the variables impacts the result"
  },
  "stage3_case": {
    "scenario": "A thoughtful open-ended theoretical or numerical problem (NO MCQ options)",
    "hints": ["Hint 1: identify knowns", "Hint 2: formula or theory principle to apply"],
    "idealExplanation": "Complete model answer / calculation"
  }
}
IMPORTANT for stage2_simulator.formula: Use ONLY variable keys defined in variables[], numbers, and + - * / ^ ().
`.trim();
      userContent = teacherContext
        ? `${langReminderTag}\nCONTEXT:\n${teacherContext}\n\nBuild an Interactive Concept Lab Game for: ${prompt}`
        : `${langReminderTag}\nBuild an Interactive Concept Lab Game for: ${prompt}`;
    } else if (mode === 'evaluate_case') {
      systemInstruction = `
You are FinSpace Academic Mentor evaluating a student's open-ended solution (NO MCQ).
${langRule}
Return ONLY valid JSON:
{
  "scoreOutOf10": 8,
  "verdict": "Strong Reasoning / Partially Correct / Needs Review",
  "feedback": "Constructive detailed feedback explaining what was right and what to improve",
  "modelTakeaway": "Concise ideal logic or calculation"
}
`.trim();
      userContent = `${langReminderTag}\nPROBLEM:\n${casePrompt}\n\nSTUDENT'S SOLUTION:\n${userSolution}`;
    } else {
      const eli10Rules = isEli10
        ? `
CLASS 2-3 CHILDLIKE STORYTELLING STYLE (MANDATORY FOR ELI10):
- Imagine explaining this to an 8-year-old child sitting right next to you.
- Start "analogy" directly with: "মনে করো তোমার কাছে ১,০০০ টাকা আছে..." (or a super playful story with small Bangladeshi Taka amounts like ৳১,০০০, ৳১০০, ৳২০০, ৳৫০০).
- Walk through every single rupee/taka spent and left over in warm, conversational Bangla ("এখন দেখো, তুমি এখান থেকে ১০০ টাকা খরচ করলে... তাহলে তোমার হাতে বাকি থাকল...").
- Keep every node in "diagram" and every step in "steps" strictly in easy, affectionate Bangla using those exact small numbers from the story—zero textbook jargon!
- Then in "examAnswer.english", switch cleanly to a sharp, high-scoring university Exam-Ready Answer in PURE ENGLISH ONLY (4-6 clear academic sentences ready to write in an exam).
`
        : '';

      systemInstruction = `
You are FinSpace Visual Academic Architect. Never reply with plain unstructured walls of text.
Course Context: ${courseTitle}
Task Mode: ${mode ?? 'ask'}
${eli10Rules}
${langRule}

Return ONLY a valid JSON object matching this EXACT schema (no markdown fences):
{
  "title": "Clear Topic Heading",
  "analogy": "Concrete everyday story starting with simple Taka numbers",
  "summary": "2-3 crystal-clear simple sentences summarizing the core idea",
  "diagram": {
    "type": "flow",
    "title": "চিত্রের মাধ্যমে সহজ হিসাব / Visual Flow",
    "nodes": [
      { "label": "ধাপ ১", "detail": "সহজ কথা বা টাকার হিসাব" },
      { "label": "ধাপ ২", "detail": "সহজ কথা বা টাকার হিসাব" },
      { "label": "ধাপ ৩", "detail": "সহজ কথা বা টাকার হিসাব" },
      { "label": "ধাপ ৪", "detail": "সহজ কথা বা টাকার হিসাব" }
    ]
  },
  "formula": {
    "expression": "Optional formula string e.g. EBIT = Revenue - Operating Expenses, or null if pure theory",
    "variables": [
      { "symbol": "Revenue", "meaning": "মোট বিক্রি করে পাওয়া টাকা" }
    ]
  },
  "steps": [
    { "heading": "ধাপ ১", "detail": "গল্পের মতো করে সহজ ব্যাখ্যা", "example": "যেমন: ১,০০০ - ১০০ = ৯০০ টাকা" }
  ],
  "examAnswer": {
    "english": "A crisp, formal, 4-6 sentence Exam-Ready Answer strictly in pure academic English.",
    "difficultWords": []
  },
  "takeaways": ["সহজ মূল কথা ১", "সহজ মূল কথা ২", "সহজ মূল কথা ৩"],
  "examTip": "পরীক্ষায় মনে রাখার সহজ কৌশল"
}
Note: Prioritize Teacher-Uploaded Material Context when provided. Never invent fake file names or page numbers.
`.trim();
      userContent = teacherContext
        ? `${langReminderTag}\nTEACHER-UPLOADED MATERIAL:\n${teacherContext}\n\nSTUDENT REQUEST:\n${prompt}`
        : `${langReminderTag}\nSTUDENT REQUEST:\n${prompt}`;
    }

    let rawText = '';
    let lastErr: unknown = null;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: userContent,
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

    if (mode === 'game_lab') {
      const lab = extractJson(rawText);
      await adminDb.collection('ai_history').add({
        userId: actor.uid,
        courseId: courseId ?? null,
        mode: 'game_lab',
        prompt: prompt.trim(),
        answer: JSON.stringify({
          title: `Concept Lab: ${prompt.trim()}`,
          summary: 'Interactive 3-Stage Concept Simulation & Case Challenge completed.',
        }),
        sourcesUsed: availableSources,
        createdAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ lab, sourcesUsed: availableSources });
    }

    if (mode === 'evaluate_case') {
      const evaluation = extractJson(rawText);
      return NextResponse.json({ evaluation });
    }

    let structuredPayload: unknown = null;
    try {
      structuredPayload = extractJson(rawText);
    } catch {
      structuredPayload = {
        title: prompt.trim(),
        summary: rawText,
        analogy: '',
        steps: [],
        takeaways: [],
        examTip: '',
      };
    }

    const serialized = JSON.stringify(structuredPayload);

    await adminDb.collection('ai_history').add({
      userId: actor.uid,
      courseId: courseId ?? null,
      materialId: materialId ?? null,
      mode: mode ?? 'ask',
      prompt: prompt.trim(),
      answer: serialized,
      sourcesUsed: availableSources,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ structured: structuredPayload, sourcesUsed: availableSources });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'FinSpace AI error.';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 500 });
  }
}
