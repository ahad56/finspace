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
              error: `Could not read "${title}". Google Drive links must be set to "Anyone with the link", OR Admin can click "Index for AI" on the Materials page, OR paste the relevant text below.`,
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
        ? 'LANGUAGE: Write explanations strictly in crisp, natural Bengali (বাংলা). Preserve mathematical symbols/formulas in standard English notation.'
        : outputLanguage === 'mix'
        ? 'LANGUAGE (ENGLISH + BANGLA MIX): Keep explanations concise in Bengali (বাংলা) while keeping technical/math symbols and exam statements crisp.'
        : 'LANGUAGE: Write strictly in clear, concise academic English.';

    let systemInstruction = '';

    switch (mode) {
      case 'visual_notes':
        systemInstruction = `
You are FinSpace AI in VISUALIZED NOTES mode. Keep every line concise and crisp (mobile-friendly, no bloated text).
Course: ${courseTitle}
${langInstruction}
Return ONLY valid JSON matching:
{
  "modeType": "visual_notes",
  "title": "Topic Title",
  "definition": "Crisp 1-2 sentence definition",
  "diagram": { "title": "Process / Concept Flow", "nodes": [{ "label": "Node", "detail": "Short 1-line meaning" }] },
  "mindMap": [{ "branch": "Main Branch", "points": ["Concise point 1", "Concise point 2"] }],
  "comparisonTable": { "title": "Optional Comparison Title (or null)", "headers": ["Aspect", "Concept A", "Concept B"], "rows": [["Key Basis", "Detail A", "Detail B"]] },
  "formula": { "expression": "Formula or null", "variables": [{ "symbol": "X", "meaning": "Meaning" }] },
  "takeaways": ["Key revision point 1", "Key revision point 2"]
}`.trim();
        break;

      case 'eli10':
        systemInstruction = `
You are FinSpace AI in ELI10 EXPLANATION mode.
Course: ${courseTitle}
Explain like teaching a Class 2-3 child in super simple, crisp Bengali (বাংলা) using short everyday Bangladeshi Taka examples (৳1,000, ৳100, ৳500)—avoiding long paragraphs!
Then give a clean PURE ENGLISH Exam-Ready Answer at the end.
Return ONLY valid JSON matching:
{
  "modeType": "eli10",
  "title": "Simple Topic Title",
  "story": "Short, vivid everyday story starting with e.g. মনে করো তোমার কাছে ১,০০০ টাকা আছে...",
  "diagram": { "title": "সহজ হিসাবের চিত্র", "nodes": [{ "label": "ধাপ ১", "detail": "সহজ টাকার হিসাব" }] },
  "steps": [{ "heading": "সহজ ধাপ", "detail": "সংক্ষিপ্ত সহজ কথা", "example": "১,০০০ - ১০০ = ৯০০ টাকা" }],
  "whatItMeans": "1. What it means (সহজ কথায় এর মানে)",
  "simpleExample": "2. A simple example (ছোট্ট উদাহরণ)",
  "mostImportant": "3. Most important thing to remember (মূল কথা)",
  "examAnswerEnglish": "Clean, formal academic English answer (3-5 crisp sentences) ready to write in the exam script."
}`.trim();
        break;

      case 'exam_ready':
        systemInstruction = `
You are FinSpace AI in EXAM READY ANSWER mode for ${marks} MARKS.
Course: ${courseTitle}
Adapt depth strictly for ${marks} Marks (2: 2-4 crisp sentences, 5: def + 3-4 concise points, 10: intro + 5-6 structured headings/points + conclusion, 15: comprehensive structured script with formulas/examples + conclusion).
Format cleanly just like a top-scoring university exam answer script.
${outputLanguage === 'bn' ? 'Write in formal academic Bangla.' : 'Write strictly in formal academic English.'}
Return ONLY valid JSON matching:
{
  "modeType": "exam_ready",
  "title": "Question / Topic Heading",
  "marks": ${Number(marks) || 10},
  "introduction": "Formal opening definition",
  "sections": [{ "heading": "1. Point Heading", "points": ["Focused exam-script point"] }],
  "formula": "Optional clean formula or null",
  "conclusion": "Concise formal conclusion (null for 2 marks)",
  "keyTerms": ["Term 1", "Term 2"]
}`.trim();
        break;

      case 'materials_based':
        systemInstruction = `
You are FinSpace AI in STRICT MATERIALS-BASED ANSWER mode.
Course: ${courseTitle}
${langInstruction}
Treat ONLY the provided Material Context as authority. Preserve exact terminology and cite [Source: ... | Page ...]. Never invent references.
Return ONLY valid JSON matching:
{
  "modeType": "materials_based",
  "title": "Topic from Material",
  "sourceName": "Exact source name",
  "foundInSource": true,
  "missingNotice": "",
  "directAnswer": "Concise faithful explanation with page citations",
  "preservedTerms": [{ "term": "Original Term", "sourceMeaning": "Definition per material" }],
  "citations": ["Source Name / Page X"]
}`.trim();
        break;

      case 'smart_summary':
        systemInstruction = `
You are FinSpace AI in SMART SUMMARY mode (${summaryType}).
Course: ${courseTitle}
${langInstruction}
Keep bullets tight and revision-ready.
Return ONLY valid JSON matching:
{
  "modeType": "smart_summary",
  "title": "Summary Title",
  "summaryType": "${summaryType}",
  "coreDefinitions": [{ "term": "Concept", "definition": "Concise definition" }],
  "formulas": ["Formula 1 with short meaning"],
  "keyPoints": ["Revision bullet 1", "Revision bullet 2", "Revision bullet 3"],
  "examples": ["Short example"],
  "examHighlights": ["Exam focus point"]
}`.trim();
        break;

      case 'math_solver':
        systemInstruction = `
You are FinSpace AI in MATHEMATICAL PROBLEM SOLVER mode.
Course: ${courseTitle}
${langInstruction}
CRITICAL NOTEBOOK FORMATTING RULES (write exactly how students write neatly on exam paper):
1. "given": concise symbol = value pairs (e.g. {"symbol": "PV", "value": "৳10,000"}, {"symbol": "r", "value": "10% = 0.10"}).
2. "formula": clean standard formula e.g. "FV = PV × (1 + r)^n".
3. "calculations": EACH line MUST be a tight vertical notebook step starting cleanly with "=" (or "LHS = ...") so they align neatly one below another! Example:
   - {"step": "Substitute", "expression": "FV = 10,000 × (1 + 0.10)^3", "result": ""}
   - {"step": "Simplify", "expression": "= 10,000 × (1.10)^3", "result": ""}
   - {"step": "Multiply", "expression": "= 10,000 × 1.331", "result": ""}
   - {"step": "Result", "expression": "= ৳13,310", "result": "৳13,310"}
4. Always include proper units in "finalAnswer" (e.g. "FV = ৳13,310").
${studentAttempt ? `The student also wrote: "${studentAttempt}". Identify any mistake in "mistakeAnalysis".` : ''}
Return ONLY valid JSON matching:
{
  "modeType": "math_solver",
  "title": "Problem Title",
  "given": [{ "symbol": "PV", "value": "৳10,000" }],
  "toFind": "FV = ?",
  "formula": "FV = PV × (1 + r)^n",
  "whyFormula": "Short 1-line reason why this formula applies",
  "calculations": [
    { "step": "Step 1", "expression": "FV = 10,000 × (1 + 0.10)^3", "result": "" },
    { "step": "Step 2", "expression": "= 10,000 × (1.10)^3", "result": "" },
    { "step": "Step 3", "expression": "= 10,000 × 1.331", "result": "" },
    { "step": "Final", "expression": "= ৳13,310", "result": "৳13,310" }
  ],
  "finalAnswer": "FV = ৳13,310",
  "verification": "Short 1-line verification",
  "mistakeAnalysis": ${studentAttempt ? '"Exact feedback on attempt"' : 'null'}
}`.trim();
        break;

      case 'interactive_sim':
        systemInstruction = `
You are FinSpace AI in INTERACTIVE GAME & SIMULATION mode. THIS IS NOT AN MCQ QUIZ!
Course: ${courseTitle}
${langInstruction}
Return ONLY valid JSON matching:
{
  "modeType": "interactive_sim",
  "conceptTitle": "Simulation Title",
  "simType": "Real-Life Decision & Quantitative Model",
  "role": "Your Role (e.g. Corporate Financial Manager)",
  "objective": "Clear mission objective",
  "scenarioSetup": "Realistic setting",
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
    "theoryExplanation": "Synthesis of the theory experienced",
    "decisionPrinciples": ["Principle 1", "Principle 2"],
    "keyFormulas": ["Key formula used"],
    "learningRecap": "Concise recap"
  }
}
CRITICAL for simulator.formula: Use ONLY keys in variables[], numbers, and + - * / ^ ().`.trim();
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
