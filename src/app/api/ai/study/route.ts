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

function selectRelevantPages(
  pages: { pageNumber: number; text: string }[],
  queryPrompt: string,
  limit = 10
) {
  if (pages.length <= limit) return pages;
  const keywords = queryPrompt
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const scored = pages.map((p, idx) => {
    const lower = p.text.toLowerCase();
    let score = idx < 2 ? 1 : 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 3;
    }
    return { page: p, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, limit)
    .map((s) => s.page)
    .sort((a, b) => a.pageNumber - b.pageNumber);
}

function toDirectDriveUrl(rawUrl: string): string {
  const m =
    rawUrl.match(/drive\.google\.com\/file\/d\/([^/]+)/i) ||
    rawUrl.match(/drive\.google\.com\/open\?id=([^&]+)/i);
  return m?.[1] ? `https://drive.google.com/uc?export=download&id=${m[1]}` : rawUrl;
}

const CORE_ACADEMIC_RULES = `
You are FinSpace AI, a specialized academic tutor for university BBA, Finance & Banking, Accounting, Business Math, Statistics, and Economics students.
STRICT ACCURACY & CLEAN TEXT RULES:
1. Never invent facts, formulas, definitions, statistics, or references.
2. NEVER use #, ##, ###, *, **, $, $$, backticks, or LaTeX backslash commands (\\times, \\frac) inside JSON text values. Use normal symbols like ×, ÷, =, ^n.
3. Prioritize uploaded/selected teacher materials when provided; never claim access to a file unless its text was provided.
`.trim();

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
      mode = 'eli10',
      outputLanguage = 'mix',
      marks = 10,
      summaryType = 'Topic Summary',
      studentAttempt = '',
      sessionHistory = [],
    } = await req.json();

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Please enter a topic, question, or math problem.' }, { status: 400 });
    }

    let courseTitle = 'BBA / Finance & Banking';
    if (courseId) {
      const cSnap = await adminDb.doc(`courses/${courseId}`).get();
      if (cSnap.exists) courseTitle = `${cSnap.data()!.code} — ${cSnap.data()!.title}`;
    }

    let teacherContext = '';
    const availableSources: string[] = [];

    if (materialId) {
      const matRef = adminDb.doc(`materials/${materialId}`);
      const matSnap = await matRef.get();
      const textRef = adminDb.doc(`materials_text/${materialId}`);
      let textSnap = await textRef.get();

      if (matSnap.exists) {
        const mat = matSnap.data()!;
        const title = mat.title;

        if (!textSnap.exists && mat.externalUrl) {
          try {
            const directUrl = toDirectDriveUrl(mat.externalUrl);
            const fRes = await fetch(directUrl, { redirect: 'follow' });
            const cType = (fRes.headers.get('content-type') || '').toLowerCase();
            if (fRes.ok && !cType.includes('text/html')) {
              const buf = Buffer.from(await fRes.arrayBuffer());
              if (buf.byteLength <= 10 * 1024 * 1024) {
                const safeMime = cType.includes('image/') ? cType.split(';')[0] : 'application/pdf';
                const extRes = await ai.models.generateContent({
                  model: CANDIDATE_MODELS[0],
                  contents: [
                    {
                      role: 'user',
                      parts: [
                        { inlineData: { data: buf.toString('base64'), mimeType: safeMime } },
                        { text: 'Extract all readable text clearly, separating pages with "=== PAGE N ===".' },
                      ],
                    },
                  ],
                });
                const rawExtracted = (extRes.text ?? '').trim().slice(0, 350000);
                if (rawExtracted) {
                  const autoPages: { pageNumber: number; text: string }[] = [];
                  for (let i = 0; i < rawExtracted.length; i += 2400) {
                    autoPages.push({ pageNumber: autoPages.length + 1, text: rawExtracted.slice(i, i + 2400) });
                  }
                  await textRef.set({
                    materialId,
                    courseId: mat.courseId,
                    semesterId: mat.semesterId,
                    pages: autoPages,
                    indexedAt: FieldValue.serverTimestamp(),
                  });
                  await matRef.update({ extractionStatus: 'indexed', pageCount: autoPages.length });
                  textSnap = await textRef.get();
                }
              }
            }
          } catch {
            // Live fetch failed -> handled below
          }
        }

        if (textSnap.exists) {
          availableSources.push(title);
          const allPages = (textSnap.data()!.pages ?? []) as { pageNumber: number; text: string }[];
          const topPages = selectRelevantPages(allPages, prompt);
          teacherContext = topPages
            .map((p) => `[Source: ${title} | Page ${p.pageNumber}]\n${p.text}`)
            .join('\n\n');
        } else if (mode === 'materials_based' && !pastedMaterialText?.trim()) {
          return NextResponse.json(
            {
              error: `Could not read "${title}". Google Drive links must be set to "Anyone with the link", OR Admin can click "Index for AI" on the Materials page, OR paste the text excerpt below.`,
            },
            { status: 422 }
          );
        }
      }
    }

    if (pastedMaterialText?.trim()) {
      availableSources.push('Student-Selected Material Excerpt');
      teacherContext = `${teacherContext}\n\n[Selected Material Excerpt]\n${pastedMaterialText.trim()}`.trim();
    }

    const sessionContextText =
      Array.isArray(sessionHistory) && sessionHistory.length > 0
        ? `RECENT SESSION CONTEXT:\n${sessionHistory
            .slice(-4)
            .map((h: { prompt: string; mode: string }) => `- Previous (${h.mode}): ${h.prompt}`)
            .join('\n')}`
        : '';

    const langInstruction =
      outputLanguage === 'bn'
        ? 'LANGUAGE: Write explanations strictly in natural, easy Bengali (বাংলা). Preserve essential technical terms and math symbols in English.'
        : outputLanguage === 'mix'
        ? 'LANGUAGE (BANGLA + ENGLISH): Explain concepts in simple conversational Bangla while preserving key technical English terms accurately, and keep formal exam-ready English answers strictly separate and clean.'
        : 'LANGUAGE: Write strictly in formal, easy-to-understand academic English.';

    let systemInstruction = '';

    switch (mode) {
      case 'visual_notes':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: VISUALIZED NOTES | Course: ${courseTitle}
${langInstruction}
Return ONLY valid JSON:
{
  "modeType": "visual_notes",
  "title": "Topic Title",
  "definition": "Concise 1-2 sentence definition",
  "diagram": { "title": "Visual Flowchart", "nodes": [{ "label": "Node", "detail": "Short meaning" }] },
  "mindMap": [{ "branch": "Main Branch", "points": ["Point 1", "Point 2"] }],
  "comparisonTable": { "title": "Optional Comparison Title or null", "headers": ["Basis", "A", "B"], "rows": [["Item", "Val A", "Val B"]] },
  "formula": { "expression": "Formula or null", "variables": [{ "symbol": "X", "meaning": "Meaning" }] },
  "takeaways": ["Key point 1", "Key point 2"]
}`.trim();
        break;

      case 'eli10':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: ELI10 EXPLANATION | Course: ${courseTitle}
Explain as if teaching a 10-year-old / Class 2-3 student in simple conversational Bangla (বাংলা) with everyday Bangladeshi Taka examples (৳1,000, ৳100, ৳500) before introducing academic terminology gradually.
Keep the English exam-ready answer separate at the end.
Return ONLY valid JSON:
{
  "modeType": "eli10",
  "title": "Simple Topic Title",
  "story": "Everyday story starting with e.g. মনে করো তোমার কাছে ১,০০০ টাকা আছে...",
  "diagram": { "title": "সহজ হিসাবের চিত্র", "nodes": [{ "label": "ধাপ ১", "detail": "সহজ টাকার হিসাব" }] },
  "steps": [{ "heading": "সহজ ধাপ", "detail": "সহজ বাংলা ব্যাখ্যা", "example": "১,০০০ - ১০০ = ৯০০ টাকা" }],
  "whatItMeans": "1. What it means (সহজ ভাষায় এর আসল মানে)",
  "simpleExample": "2. Simple example (ছোট্ট বাস্তব উদাহরণ)",
  "mostImportant": "3. Most important thing to remember (মূল কথা)",
  "examAnswerEnglish": "Clean, formal academic English exam-ready answer (3-5 crisp sentences)."
}`.trim();
        break;

      case 'exam_ready':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: EXAM READY ANSWER FOR ${marks} MARKS | Course: ${courseTitle}
MARKS PROPORTIONALITY RULE (STRICT):
- 2 Marks: Short, direct definition or answer (2-4 sentences). Set conclusion to null.
- 3 Marks: Definition with a brief focused explanation (1 short paragraph + 2 points). Set conclusion to null.
- 5 Marks: Definition, explanation, and 3-4 essential points.
- 7 Marks: Detailed explanation with organized numbered headings, points, and a relevant example.
- 10 Marks: Comprehensive university-level answer with formal Definition/Introduction, detailed discussion headings, example/formula, and Conclusion.
${outputLanguage === 'bn' ? 'Write in formal academic Bangla.' : 'Write strictly in formal academic English ready for an examination script.'}
Return ONLY valid JSON:
{
  "modeType": "exam_ready",
  "title": "Question Heading",
  "marks": ${Number(marks) || 10},
  "introduction": "Definition / Introduction",
  "sections": [{ "heading": "1. Point Heading", "points": ["Focused academic paragraph or explanation"] }],
  "formula": "Optional relevant formula or null",
  "example": "Relevant example only when it improves understanding, else null",
  "conclusion": "Concise formal conclusion (null for 2 or 3 marks)"
}`.trim();
        break;

      case 'materials_based':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: SLIDE & MATERIALS-BASED ANSWERING | Course: ${courseTitle}
${langInstruction}
1. Prioritize the teacher's exact uploaded/pasted material. Preserve definitions, classifications, and terminology.
2. Do NOT add outside theories as if they were in the teacher's notes. Put any helpful outside clarification ONLY in "supplementaryNote" clearly labeled.
3. If information is missing from available materials, set "foundInSource": false and state clearly what is missing.
Return ONLY valid JSON:
{
  "modeType": "materials_based",
  "title": "Topic from Material",
  "sourceName": "Exact source name",
  "foundInSource": true,
  "missingNotice": "",
  "directAnswer": "Faithful explanation from the teacher's material with [Source / Page X] citations",
  "preservedTerms": [{ "term": "Original Term", "sourceMeaning": "Exact meaning per teacher's note" }],
  "supplementaryNote": "Optional clearly labeled outside clarification, or null",
  "citations": ["Source Name / Page X"]
}`.trim();
        break;

      case 'question_bank':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: QUESTION BANK & PAST EXAM SOLVER | Course: ${courseTitle}
Marks hint: ${marks} Marks
${outputLanguage === 'bn' ? 'Write in formal academic Bangla.' : 'Write exam answer in formal academic English (with short Bangla hint only if outputLanguage is mix).'}
Identify the question, marks, chapter, and exam year if present in the input/materials (never invent missing metadata). Answer strictly per the question's marks without combining unrelated questions.
Return ONLY valid JSON:
{
  "modeType": "question_bank",
  "title": "Identified Question",
  "marks": ${Number(marks) || 10},
  "chapter": "Chapter name if known, else 'Relevant Course Chapter'",
  "examYear": "Exam year if given in question/material, else null",
  "sourceUsed": "Teacher material name or 'Standard Syllabus'",
  "introduction": "Direct definition / opening",
  "sections": [{ "heading": "1. Heading", "points": ["Concise exam-ready explanation"] }],
  "formula": "Optional formula or null",
  "conclusion": "Brief conclusion or null"
}`.trim();
        break;

      case 'smart_summary':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: SMART SUMMARY (${summaryType}) | Course: ${courseTitle}
${langInstruction}
Return ONLY valid JSON:
{
  "modeType": "smart_summary",
  "title": "Summary Title",
  "summaryType": "${summaryType}",
  "coreDefinitions": [{ "term": "Concept", "definition": "Essential definition" }],
  "formulas": ["Formula 1 = ..."],
  "keyPoints": ["High-yield revision point 1", "Revision point 2"],
  "examples": ["Concise example"],
  "examHighlights": ["Most exam-important cue"]
}`.trim();
        break;

      case 'math_solver':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: MATHEMATICAL / NUMERICAL PROBLEM SOLVER | Course: ${courseTitle}
${langInstruction}
Follow the exact 5-step exam structure: Given Information -> Required -> Formula -> Step-by-Step Solution (with beginner ELI10 clarity on tricky steps, calculus rules if differentiation/integration, simplest manual exam method) -> Final Answer.
IF the problem is ambiguous or missing required numerical values, explain clearly in "missingInfoNotice" and do NOT invent missing numbers!
IF it is a Statistics problem requiring a table (mean, SD, regression, frequency) OR Finance cashflow/amortization schedule, populate "table".
IF it is a Graphical problem (Break-Even, Demand/Supply Equilibrium, Cost/Revenue, Linear Function), populate "graph" accurately so plotted lines and intersection coordinates match your algebraic solution!
${studentAttempt ? `The student also attempted: "${studentAttempt}". Identify exact mistakes in "mistakeAnalysis".` : ''}
Return ONLY valid JSON:
{
  "modeType": "math_solver",
  "title": "Problem Title",
  "missingInfoNotice": null,
  "given": [{ "symbol": "Present Value (PV)", "value": "৳10,000" }],
  "toFind": "Future Value (FV) = ?",
  "formula": "FV = PV × (1 + r)^n",
  "whyFormula": "Short reason why this formula is appropriate",
  "table": null,
  "graph": null,
  "calculations": [
    { "step": "1", "expression": "FV = 10,000 × (1 + 0.10)^3", "note": "Substitute given values into the formula" },
    { "step": "2", "expression": "= 10,000 × (1.10)^3", "note": null },
    { "step": "3", "expression": "= 10,000 × 1.331", "note": null },
    { "step": "4", "expression": "= ৳13,310", "note": null }
  ],
  "finalAnswer": "FV = ৳13,310",
  "verification": "Quick accuracy verification",
  "mistakeAnalysis": ${studentAttempt ? '"Exact feedback on student attempt"' : 'null'}
}
Schema when "table" is needed: {"title":"Calculation Table","headers":["Col1","Col2"],"rows":[["val1","val2"]]}.
Schema when "graph" is needed: {"title":"Graph Title","xLabel":"Quantity (Q)","yLabel":"Amount (৳)","xMin":0,"xMax":100,"yMin":0,"yMax":1000,"curves":[{"label":"Total Revenue","points":[{"x":0,"y":0},{"x":100,"y":1000}]}],"highlights":[{"x":50,"y":500,"label":"Break-Even (50, 500)"}]}.`.trim();
        break;

      case 'interactive_sim':
        systemInstruction = `
${CORE_ACADEMIC_RULES}
MODE: INTERACTIVE GAME & SIMULATION (NOT AN MCQ QUIZ!) | Course: ${courseTitle}
${langInstruction}
Return ONLY valid JSON:
{
  "modeType": "interactive_sim",
  "conceptTitle": "Simulation Title",
  "simType": "Real-Life Decision & Quantitative Model",
  "role": "Your Role (e.g. Financial Manager / Bank Credit Officer)",
  "objective": "Clear mission objective",
  "scenarioSetup": "Realistic university/business scenario",
  "decisions": [
    {
      "id": "d1",
      "prompt": "Decision challenge 1",
      "options": [
        { "label": "Choice A", "impactScore": 25, "outcomeSummary": "What happened & why", "theoryReason": "Underlying theory" },
        { "label": "Choice B", "impactScore": 10, "outcomeSummary": "Tradeoff", "theoryReason": "Underlying theory" }
      ]
    }
  ],
  "simulator": {
    "title": "Dynamic Variable Model",
    "missionText": "Target goal using sliders",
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
    "theoryExplanation": "Synthesis of the academic theory experienced",
    "decisionPrinciples": ["Principle 1", "Principle 2"],
    "keyFormulas": ["Key formula used"],
    "learningRecap": "Concise learning recap"
  }
}
CRITICAL for simulator.formula: Use ONLY keys in variables[], numbers, and + - * / ^ ().`.trim();
        break;

      default:
        systemInstruction = `${CORE_ACADEMIC_RULES} ${langInstruction} Return JSON with modeType:"visual_notes", title, definition, takeaways.`;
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
