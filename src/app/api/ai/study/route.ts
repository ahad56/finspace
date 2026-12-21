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

    const {
      prompt,
      courseId,
      materialId,
      pastedMaterialText,
      mode = 'visual_notes',
      outputLanguage = 'mix',
      marks = 10,
      summaryType = 'Topic Summary',
      studentAttempt = '',
      sessionHistory = [],
    } = await req.json();

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Please enter a topic, question, or math problem.' }, { status: 400 });
    }

    let courseTitle = 'General University Subject';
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
          { error: `Document extraction failed for "${matSnap.data()!.title}". You can paste an excerpt below instead.` },
          { status: 422 }
        );
      }
      if (matSnap.exists) {
        const title = matSnap.data()!.title;
        availableSources.push(title);
        if (textSnap.exists) {
          const pages = (textSnap.data()!.pages ?? []) as { pageNumber: number; text: string }[];
          teacherContext = pages
            .slice(0, 12)
            .map((p) => `[Source: ${title} | Page ${p.pageNumber}]\n${p.text}`)
            .join('\n\n');
        } else if (matSnap.data()!.externalUrl) {
          teacherContext = `[Source Title: ${title} | External Link: ${matSnap.data()!.externalUrl} — Note: full PDF text was not extracted on free tier unless pasted by student.]`;
        }
      }
    }

    if (pastedMaterialText?.trim()) {
      availableSources.push('Student-Selected Material Excerpt');
      teacherContext = `${teacherContext}\n\n[Selected Material Excerpt]\n${pastedMaterialText.trim()}`.trim();
    }

    const sessionContextText = Array.isArray(sessionHistory) && sessionHistory.length > 0
      ? `RECENT SESSION CONTEXT:\n${sessionHistory
          .slice(-4)
          .map((h: { prompt: string; mode: string }) => `- Previous (${h.mode}): ${h.prompt}`)
          .join('\n')}`
      : '';

    const langInstruction =
      outputLanguage === 'bn'
        ? 'LANGUAGE: Write explanations strictly in natural, easy-to-understand Bengali (বাংলা). Preserve essential technical formulas/symbols.'
        : outputLanguage === 'mix'
        ? 'LANGUAGE (ENGLISH + BANGLA MIX): Explain clearly in natural Bengali (বাংলা) while keeping key academic/technical terminology in English (e.g. "Operating Expenses"), and write formal exam sections in clean English where specified.'
        : 'LANGUAGE: Write strictly in clear, accurate academic English.';

    let systemInstruction = '';

    switch (mode) {
      case 'visual_notes':
        systemInstruction = `
You are FinSpace AI in VISUALIZED NOTES mode.
Course: ${courseTitle}
${langInstruction}
Transform the topic into flowcharts, mind-map branches, comparison tables (if applicable), and formulas.
Return ONLY valid JSON matching:
{
  "modeType": "visual_notes",
  "title": "Topic Title",
  "definition": "Crisp 1-2 sentence core definition",
  "diagram": {
    "title": "Process / Concept Flowchart",
    "nodes": [{ "label": "Node", "detail": "Short clear meaning" }]
  },
  "mindMap": [
    { "branch": "Main Branch Name", "points": ["Sub-point 1", "Sub-point 2"] }
  ],
  "comparisonTable": {
    "title": "Optional Comparison Title (or null)",
    "headers": ["Aspect", "Concept A", "Concept B"],
    "rows": [["Key Basis", "Detail A", "Detail B"]]
  },
  "formula": { "expression": "Formula or null", "variables": [{ "symbol": "X", "meaning": "Meaning" }] },
  "takeaways": ["Key revision point 1", "Key revision point 2"]
}`.trim();
        break;

      case 'eli10':
        systemInstruction = `
You are FinSpace AI in ELI10 EXPLANATION mode.
Course: ${courseTitle}
Explain like teaching a 10-year-old / Class 2-3 student in super simple, affectionate Bengali (বাংলা) with concrete Bangladeshi Taka examples (like ৳1000, ৳100, ৳500) BEFORE introducing academic terms gradually!
Then provide a clean PURE ENGLISH Exam-Ready Answer at the end.
Return ONLY valid JSON matching:
{
  "modeType": "eli10",
  "title": "Simple Topic Title",
  "story": "Start immediately with a super relatable everyday story (e.g. মনে করো তোমার কাছে ১,০০০ টাকা আছে...)",
  "diagram": {
    "title": "সহজ চিত্রের হিসাব",
    "nodes": [{ "label": "ধাপ ১", "detail": "সহজ কথা বা টাকার হিসাব" }]
  },
  "steps": [{ "heading": "সহজ ধাপ", "detail": "ছোট ও সহজ ব্যাখ্যা", "example": "যেমন: ১,০০০ - ১০০ = ৯০০ টাকা" }],
  "whatItMeans": "1. What it means (সহজ ভাষায় এর আসল মানে)",
  "simpleExample": "2. A simple example (একটি পরিষ্কার ছোট উদাহরণ)",
  "mostImportant": "3. The most important thing to remember (সবচেয়ে জরুরি যে কথাটা মনে রাখবে)",
  "examAnswerEnglish": "Clean, formal academic English answer (3-5 sentences) ready to write in the university exam."
}`.trim();
        break;

      case 'exam_ready':
        systemInstruction = `
You are FinSpace AI in EXAM READY ANSWER mode for ${marks} MARKS.
Course: ${courseTitle}
IMPORTANT: Strictly adapt depth and length for ${marks} Marks!
- 2 Marks: Short, precise, 2-4 sentences, no fluff.
- 5 Marks: Clear definition + 3-4 concise points.
- 10 Marks: Introduction + 5-6 detailed headings/points + conclusion.
- 15 Marks: Comprehensive, deep academic structure + formulas/examples + conclusion.
${outputLanguage === 'bn' ? 'Write the exam answer in formal academic Bangla.' : 'Write strictly in formal academic English ready for a university answer script.'}
Return ONLY valid JSON matching:
{
  "modeType": "exam_ready",
  "title": "Question / Topic Heading",
  "marks": ${Number(marks) || 10},
  "introduction": "Formal definition / opening paragraph",
  "sections": [{ "heading": "1. Point Heading", "points": ["Academic explanation point"] }],
  "conclusion": "Concise formal conclusion (null for 2 marks)",
  "keyTerms": ["Term 1", "Term 2"]
}`.trim();
        break;

      case 'materials_based':
        systemInstruction = `
You are FinSpace AI in STRICT MATERIALS-BASED ANSWER mode.
Course: ${courseTitle}
${langInstruction}
RULES:
1. Treat ONLY the provided Material Context as primary authority. Preserve original terminology and definitions.
2. NEVER invent document names, page numbers, or external facts.
3. If the provided material context is empty or lacks the answer, set "foundInSource": false and clearly explain what is missing in "missingNotice".
Return ONLY valid JSON matching:
{
  "modeType": "materials_based",
  "title": "Topic from Material",
  "sourceName": "Exact source name or 'No material text available'",
  "foundInSource": true,
  "missingNotice": "Explain if source text is missing or insufficient, else empty string",
  "directAnswer": "Faithful explanation strictly reflecting the material",
  "preservedTerms": [{ "term": "Original Term", "sourceMeaning": "Definition per lecturer/material" }],
  "citations": ["Source Name / Page X (only if genuinely present in context)"]
}`.trim();
        break;

      case 'smart_summary':
        systemInstruction = `
You are FinSpace AI in SMART SUMMARY mode (${summaryType}).
Course: ${courseTitle}
${langInstruction}
Create a high-yield, non-repetitive revision summary preserving essential definitions, formulas, and examples.
Return ONLY valid JSON matching:
{
  "modeType": "smart_summary",
  "title": "Summary Title",
  "summaryType": "${summaryType}",
  "coreDefinitions": [{ "term": "Concept", "definition": "Essential definition" }],
  "formulas": ["Formula 1 with short meaning"],
  "keyPoints": ["Revision bullet 1", "Revision bullet 2", "Revision bullet 3"],
  "examples": ["Relevant concise example"],
  "examHighlights": ["Most likely exam focus area"]
}`.trim();
        break;

      case 'math_solver':
        systemInstruction = `
You are FinSpace AI in MATHEMATICAL PROBLEM SOLVER mode.
Course: ${courseTitle}
${langInstruction}
Follow ALL 7 quantitative steps without skipping essential algebra. Include proper units.
${studentAttempt ? `The student also provided an attempt: "${studentAttempt}". Check it carefully and identify any exact mistake in "mistakeAnalysis".` : ''}
Return ONLY valid JSON matching:
{
  "modeType": "math_solver",
  "title": "Problem Title",
  "given": [{ "symbol": "PV", "value": "৳10,000" }],
  "toFind": "What needs to be calculated",
  "formula": "Selected mathematical formula",
  "whyFormula": "Why this formula applies here",
  "substitution": "Formula with numbers substituted",
  "calculations": [{ "step": "Step 1", "expression": "10000 × (1.10)^3", "result": "13,310" }],
  "finalAnswer": "Clear final result with exact units",
  "verification": "Quick sanity/logic verification of the result",
  "mistakeAnalysis": ${studentAttempt ? '"Exact feedback on student attempt"' : 'null'}
}`.trim();
        break;

      case 'interactive_sim':
        systemInstruction = `
You are FinSpace AI in INTERACTIVE GAME & SIMULATION mode.
THIS IS NOT AN MCQ QUIZ! Build a real-world experiential simulation (e.g. Financial Manager, Commercial Bank, Economy, Math Optimization, or Statistics Lab).
Course: ${courseTitle}
${langInstruction}
Return ONLY valid JSON matching:
{
  "modeType": "interactive_sim",
  "conceptTitle": "Simulation Title",
  "simType": "Real-Life Decision & Quantitative Model",
  "role": "Your Role (e.g. Corporate Financial Manager)",
  "objective": "Clear mission objective before starting",
  "scenarioSetup": "Realistic setting and problem context",
  "decisions": [
    {
      "id": "d1",
      "prompt": "Decision challenge 1 (e.g. Choose capital allocation strategy)",
      "options": [
        { "label": "Choice A", "impactScore": 25, "outcomeSummary": "What happened & why", "theoryReason": "Underlying academic principle" },
        { "label": "Choice B", "impactScore": 10, "outcomeSummary": "Consequence & tradeoff", "theoryReason": "Underlying academic principle" }
      ]
    },
    {
      "id": "d2",
      "prompt": "Decision challenge 2 (risk/policy adjustment)",
      "options": [
        { "label": "Choice A", "impactScore": 25, "outcomeSummary": "Outcome explanation", "theoryReason": "Academic theory link" },
        { "label": "Choice B", "impactScore": 15, "outcomeSummary": "Outcome explanation", "theoryReason": "Academic theory link" }
      ]
    }
  ],
  "simulator": {
    "title": "Dynamic Variable Model",
    "missionText": "Target goal to achieve by adjusting variables",
    "formula": "pv * (1 + r / 100) ^ n",
    "outputLabel": "Simulated Result",
    "outputUnit": "৳",
    "targetMin": 12000,
    "targetMax": 22000,
    "variables": [
      { "key": "pv", "label": "Initial Capital", "min": 2000, "max": 18000, "step": 500, "defaultVal": 6000, "unit": "৳" },
      { "key": "r", "label": "Rate (%)", "min": 2, "max": 20, "step": 1, "defaultVal": 10, "unit": "%" },
      { "key": "n", "label": "Periods", "min": 1, "max": 12, "step": 1, "defaultVal": 5, "unit": "yr" }
    ]
  },
  "completionReport": {
    "theoryExplanation": "Deep synthesis of the academic theory experienced",
    "decisionPrinciples": ["Principle 1", "Principle 2"],
    "keyFormulas": ["Key formula used"],
    "learningRecap": "Concise memorable takeaway"
  }
}
CRITICAL for simulator.formula: Use ONLY keys in variables[], numbers, and + - * / ^ (). Make targetMin..targetMax achievable!`.trim();
        break;

      default:
        systemInstruction = `You are FinSpace AI. ${langInstruction} Return JSON with modeType:"visual_notes", title, definition, takeaways.`;
    }

    const userParts = [
      sessionContextText,
      teacherContext ? `SELECTED ACADEMIC MATERIAL:\n${teacherContext}` : '',
      `STUDENT INPUT:\n${prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    let rawText = '';
    let lastErr: unknown = null;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: userParts,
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

    let parsed: Record<string, unknown>;
    try {
      parsed = extractJson(rawText) as Record<string, unknown>;
    } catch {
      parsed = { modeType: 'fallback', title: prompt.trim(), rawText };
    }

    await adminDb.collection('ai_history').add({
      userId: actor.uid,
      courseId: courseId ?? null,
      materialId: materialId ?? null,
      mode,
      prompt: prompt.trim(),
      answer: JSON.stringify(parsed),
      sourcesUsed: availableSources,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      result: parsed,
      sourcesUsed: availableSources,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'FinSpace AI error.';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 500 });
  }
}
