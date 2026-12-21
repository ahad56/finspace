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

    const langRule =
      outputLanguage === 'bn'
        ? `STRICT BANGLA ONLY RULE: Write ALL explanation sections (title, summary, analogy, diagram, steps, takeaways, examTip) in clear natural Bengali (বাংলা ভাষা). Only mathematical symbols and examAnswer.english use English.`
        : outputLanguage === 'mix' || isEli10
        ? `STRICT BANGLA-FIRST + ENGLISH EXAM ANSWER RULE:
1. For "analogy", "summary", "diagram", "steps", "takeaways", and "examTip": Explain warmly and clearly in NATURAL BANGLA (বাংলা), keeping ONLY essential technical terms in English inside brackets (like: "মোট বিক্রি (Revenue)", "পরিচালন খরচ (Operating Expenses)", "EBIT").
2. For "examAnswer.english": Write a clean, formal, exam-ready 3-5 sentence answer strictly in academic ENGLISH so the student can memorize/write it in the university exam!
3. For "examAnswer.difficultWords": Pick 4-6 difficult/important English words or phrases used in "examAnswer.english" and provide their exact simple Bangla meanings ("word": "...", "meaningBn": "...").`
        : `Write all content in clear academic English, with "examAnswer.english" as a formal exam-ready paragraph and "examAnswer.difficultWords" listing key terms and simple definitions.`;

    const langReminderTag =
      outputLanguage === 'bn'
        ? '[Explain in natural বাংলা; keep examAnswer.english clear]'
        : outputLanguage === 'mix' || isEli10
        ? '[CRITICAL: Explain concept warmly in বাংলা with key English terms, AND provide formal English examAnswer + Bangla meanings for hard English words!]'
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
ELI10 METHOD (Explain Like I'm 10 — STORY FIRST IN BANGLA, THEN EXAM ANSWER):
1. Do NOT open with dry textbook jargon!
2. In "analogy", start with a warm, super relatable real-life story with easy numbers (e.g., running a small tea/juice stall or shop: বিক্রি ১,০০০ টাকা, খরচ ৬০০ টাকা, হাতে রইল ৪০০ টাকা — সুদ আর ট্যাক্স দেওয়ার আগে এটাই EBIT!).
3. In "diagram", show the visual story step-by-step with numbers.
4. In "steps", build gently from that everyday story up to the real academic concept & formula.
5. Finally, fill "examAnswer" with a crisp university-standard English answer + Bangla meanings of the hard English terms!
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
  "title": "Topic Heading (English + Bangla)",
  "analogy": "Warm real-world story or everyday example with simple numbers",
  "summary": "2-3 clear sentences summarizing the core idea",
  "diagram": {
    "type": "flow",
    "title": "Visual Flow Diagram",
    "nodes": [
      { "label": "Step 1", "detail": "Short meaning or number" },
      { "label": "Step 2", "detail": "Short meaning or number" },
      { "label": "Step 3", "detail": "Short meaning or number" },
      { "label": "Step 4", "detail": "Short meaning or number" }
    ]
  },
  "formula": {
    "expression": "Optional formula e.g. EBIT = Revenue - Operating Expenses, or null if pure theory",
    "variables": [
      { "symbol": "Revenue", "meaning": "মোট বিক্রয় আয় (Total sales income)" }
    ]
  },
  "steps": [
    { "heading": "Step 1 Title", "detail": "Easy step-by-step explanation", "example": "Concrete number example" }
  ],
  "examAnswer": {
    "english": "A crisp, formal, 3-5 sentence Exam-Ready Answer in academic English.",
    "difficultWords": [
      { "word": "Operating Expenses", "meaningBn": "পরিচালন খরচ (দোকান বা ব্যবসা চালানোর দৈনন্দিন খরচ)" },
      { "word": "Obligation", "meaningBn": "বাধ্যবাধকতা বা দেনা" }
    ]
  },
  "takeaways": ["Key point 1", "Key point 2", "Key point 3"],
  "examTip": "Important exam-hall tip"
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
