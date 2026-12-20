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

    const langRule =
      outputLanguage === 'bn'
        ? `STRICT BANGLA ONLY RULE: Even if the user asked in English, write EVERY title, summary, analogy, diagram node, step, takeaway, and examTip in clear natural Bangla (বাংলা ভাষা). Only math symbols stay in English.`
        : outputLanguage === 'mix'
        ? `STRICT BILINGUAL MIX RULE (MANDATORY):
You MUST include BOTH crisp English AND natural Bengali Unicode script (বাংলা) in EVERY text field!
Format every field clearly like:
- title: "EBIT — Earnings Before Interest & Taxes (সুদ ও কর পূর্ববর্তী আয়)"
- summary: "English: ... | বাংলা: ..."
- analogy: "English story... | বাংলা: সহজ গল্পের উদাহরণ..."
- steps/nodes/takeaways/examTip: Write the key point in English, followed immediately by "| বাংলা: ..." explaining it warmly and clearly!
NEVER skip the বাংলা explanation in ANY field.`
        : `Write all content clearly in standard academic English.`;

    const langReminderTag =
      outputLanguage === 'bn'
        ? '[Respond strictly in বাংলা script]'
        : outputLanguage === 'mix'
        ? '[CRITICAL: Every single field MUST contain BOTH English AND বাংলা Unicode explanation!]'
        : '[Respond in English]';

    let systemInstruction = '';
    let userContent = '';

    if (mode === 'game_lab') {
      systemInstruction = `
You are FinSpace Interactive Concept Lab Architect. Do NOT create multiple-choice (MCQ) quizzes.
Course Context: ${courseTitle}
${langRule}

Create a 3-stage thoughtful, theory & mathematical interactive learning game on the requested topic.
Return ONLY a valid JSON object matching this EXACT schema (no markdown fences, no extra text):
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
      const eli10Rules =
        mode === 'eli10'
          ? `
ELI10 METHOD (Explain Like I'm 10 — STORY & EXAMPLE FIRST):
1. Do NOT start with dry textbook jargon!
2. In "analogy", tell a vivid, relatable everyday story with real numbers (like running a small juice stall, lemonade stand, or pocket money) that mirrors the exact concept step-by-step.
3. In "diagram", show the visual story flow with concrete numbers (e.g., Node 1: "Sold Juice ৳1,000" -> Node 2: "Paid Lemons & Rent -৳600" -> Node 3: "Leftover Profit = ৳400 (EBIT!)" -> Node 4: "Later pay Bank Interest & Tax").
4. In "steps", walk slowly from the simple story -> to the real numbers -> and finally connect it to the university exam definition & formula!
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
  "summary": "2-3 warm, super clear sentences explaining the core idea simply",
  "analogy": "A concrete real-world story or everyday example with simple numbers so anyone understands immediately",
  "diagram": {
    "type": "flow",
    "title": "Visual Step-by-Step Flow Diagram",
    "nodes": [
      { "label": "Step 1 Title", "detail": "Short clear meaning or number" },
      { "label": "Step 2 Title", "detail": "Short clear meaning or number" },
      { "label": "Step 3 Title", "detail": "Short clear meaning or number" },
      { "label": "Step 4 Title", "detail": "Short clear meaning or number" }
    ]
  },
  "formula": {
    "expression": "Optional formula string e.g. EBIT = Revenue - Operating Expenses, or null if pure theory",
    "variables": [
      { "symbol": "Revenue", "meaning": "Total sales income before expenses" }
    ]
  },
  "steps": [
    { "heading": "Gradual Step 1", "detail": "Clear easy-to-follow explanation building from the example", "example": "Concrete number example or mini-calculation" }
  ],
  "takeaways": ["Key point 1", "Key point 2", "Key point 3"],
  "examTip": "Important exam-hall tip or common mistake to avoid"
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
