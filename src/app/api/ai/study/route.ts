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

const NO_MARKDOWN_RULE =
  'STRICT CLEAN TEXT RULE: NEVER use #, ##, ###, *, **, $, $$, backticks, or LaTeX backslash commands (\\times, \\frac) anywhere inside JSON text values. Write clean plain academic text and normal symbols like ×, ÷, =, ^n.';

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
        ? 'LANGUAGE: Write explanations strictly in smooth, natural Bengali (বাংলা). Keep math symbols in standard notation.'
        : outputLanguage === 'mix'
        ? 'LANGUAGE (ENGLISH + BANGLA MIX): Write smooth Bengali explanations with essential English academic terms, and write formal exam parts in clean English.'
        : 'LANGUAGE: Write strictly in smooth, connected academic English.';

    let systemInstruction = '';

    switch (mode) {
      case 'visual_notes':
        systemInstruction = `
You are FinSpace AI in VISUALIZED NOTES mode.
Course: ${courseTitle}
${langInstruction}
${NO_MARKDOWN_RULE}
Return ONLY valid JSON matching:
{
  "modeType": "visual_notes",
  "title": "Topic Title",
  "definition": "Smooth 2-sentence definition",
  "diagram": { "title": "Process / Concept Flow", "nodes": [{ "label": "Node", "detail": "Short clear meaning" }] },
  "mindMap": [{ "branch": "Main Branch", "points": ["Clear sentence 1", "Clear sentence 2"] }],
  "comparisonTable": { "title": "Optional Comparison Title (or null)", "headers": ["Aspect", "Concept A", "Concept B"], "rows": [["Key Basis", "Detail A", "Detail B"]] },
  "formula": { "expression": "Formula or null", "variables": [{ "symbol": "X", "meaning": "Meaning" }] },
  "takeaways": ["Key revision point 1", "Key revision point 2"]
}`.trim();
        break;

      case 'eli10':
        systemInstruction = `
You are FinSpace AI in ELI10 EXPLANATION mode.
Course: ${courseTitle}
${NO_MARKDOWN_RULE}
Explain like teaching a Class 2-3 child in smooth, warm, connected Bengali (বাংলা) with everyday Bangladeshi Taka examples (৳1,000, ৳100, ৳500)—never fragmented!
Then provide a clean PURE ENGLISH Exam-Ready Answer at the end.
Return ONLY valid JSON matching:
{
  "modeType": "eli10",
  "title": "Simple Topic Title",
  "story": "Smooth everyday story starting with e.g. মনে করো তোমার কাছে ১,০০০ টাকা আছে...",
  "diagram": { "title": "সহজ হিসাবের চিত্র", "nodes": [{ "label": "ধাপ ১", "detail": "সহজ টাকার হিসাব" }] },
  "steps": [{ "heading": "সহজ ধাপ", "detail": "একটানা সহজ ব্যাখ্যা", "example": "১,০০০ - ১০০ = ৯০০ টাকা" }],
  "whatItMeans": "সহজ ভাষায় এর আসল মানে",
  "simpleExample": "একটি ছোট্ট পরিষ্কার উদাহরণ",
  "mostImportant": "সবচেয়ে জরুরি যে কথাটি মনে রাখবে",
  "examAnswerEnglish": "Smooth, formal academic English exam paragraph (4-6 connected sentences ready to write on an exam paper)."
}`.trim();
        break;

      case 'exam_ready':
        systemInstruction = `
You are FinSpace AI in EXAM READY ANSWER mode for ${marks} MARKS.
Course: ${courseTitle}
${NO_MARKDOWN_RULE}
CRITICAL EXAM SCRIPT RULE: Write smooth, connected, formal academic prose EXACTLY like a high-scoring university exam answer paper—NOT fragmented fragments!
Adapt depth strictly for ${marks} Marks:
- 2 Marks: 1 crisp formal paragraph (3-4 complete sentences).
- 5 Marks: Short introduction + 3 well-written numbered points + 1-sentence conclusion.
- 10 Marks: Formal introduction + formula/diagram if relevant + 5 well-developed numbered headings with complete paragraph explanations + formal conclusion.
- 15 Marks: Comprehensive university exam script with introduction, 6-7 thorough headings with full connected paragraphs, examples/formulas, and conclusion.
${outputLanguage === 'bn' ? 'Write in formal academic Bangla.' : 'Write strictly in formal academic English.'}
Return ONLY valid JSON matching:
{
  "modeType": "exam_ready",
  "title": "Question / Topic Heading",
  "marks": ${Number(marks) || 10},
  "introduction": "Formal opening paragraph",
  "sections": [{ "heading": "1. Point Heading", "points": ["Write a smooth, complete connected paragraph or 2 full sentences here—not broken fragments."] }],
  "formula": "Optional clean formula or null",
  "conclusion": "Concise formal concluding paragraph (null for 2 marks)",
  "keyTerms": []
}`.trim();
        break;

      case 'materials_based':
        systemInstruction = `
You are FinSpace AI in STRICT MATERIALS-BASED ANSWER mode.
Course: ${courseTitle}
${langInstruction}
${NO_MARKDOWN_RULE}
Treat ONLY the provided Material Context as authority. Write smooth connected paragraphs faithfully reflecting the material, citing [Source / Page X] cleanly. Never invent references.
Return ONLY valid JSON matching:
{
  "modeType": "materials_based",
  "title": "Topic from Material",
  "sourceName": "Exact source name",
  "foundInSource": true,
  "missingNotice": "",
  "directAnswer": "Smooth connected explanation strictly reflecting the material",
  "preservedTerms": [{ "term": "Original Term", "sourceMeaning": "Definition per material" }],
  "citations": ["Source Name / Page X"]
}`.trim();
        break;

      case 'smart_summary':
        systemInstruction = `
You are FinSpace AI in SMART SUMMARY mode (${summaryType}).
Course: ${courseTitle}
${langInstruction}
${NO_MARKDOWN_RULE}
Return ONLY valid JSON matching:
{
  "modeType": "smart_summary",
  "title": "Summary Title",
  "summaryType": "${summaryType}",
  "coreDefinitions": [{ "term": "Concept", "definition": "Clear complete sentence definition" }],
  "formulas": ["Formula 1 = ..."],
  "keyPoints": ["Complete revision sentence 1", "Complete revision sentence 2"],
  "examples": ["Concise example"],
  "examHighlights": ["Exam focus point"]
}`.trim();
        break;

      case 'math_solver':
        systemInstruction = `
You are FinSpace AI in MATHEMATICAL PROBLEM SOLVER mode.
Course: ${courseTitle}
${langInstruction}
${NO_MARKDOWN_RULE}
CRITICAL EXAM NOTEBOOK FORMATTING RULES (Write cleanly just like a university student writes on an exam paper):
1. "given": list every known variable cleanly (e.g. {"symbol": "Present Value (PV)", "value": "৳10,000"}, {"symbol": "Interest Rate (r)", "value": "10% = 0.10"}).
2. "toFind": what is required (e.g. "Future Value (FV) = ?").
3. "formula": clean standard formula using normal math symbols × ÷ ^ (e.g. "FV = PV × (1 + r)^n"). NEVER use $ or \\frac or *.
4. "calculations": EACH step MUST flow naturally line by line just like handwritten math on paper:
   - {"step": "1", "expression": "FV = 10,000 × (1 + 0.10)^3", "result": ""}
   - {"step": "2", "expression": "= 10,000 × (1.10)^3", "result": ""}
   - {"step": "3", "expression": "= 10,000 × 1.331", "result": ""}
   - {"step": "4", "expression": "= ৳13,310", "result": ""}
5. "finalAnswer": clear final answer with unit (e.g. "FV = ৳13,310").
${studentAttempt ? `The student also tried: "${studentAttempt}". Identify any mistake in "mistakeAnalysis".` : ''}
Return ONLY valid JSON matching:
{
  "modeType": "math_solver",
  "title": "Problem Title",
  "given": [{ "symbol": "Present Value (PV)", "value": "৳10,000" }],
  "toFind": "Future Value (FV) = ?",
  "formula": "FV = PV × (1 + r)^n",
  "whyFormula": "Short 1-line explanation of why this formula applies",
  "calculations": [
    { "step": "1", "expression": "FV = 10,000 × (1 + 0.10)^3", "result": "" },
    { "step": "2", "expression": "= 10,000 × 1.331", "result": "" },
    { "step": "3", "expression": "= ৳13,310", "result": "" }
  ],
  "finalAnswer": "FV = ৳13,310",
  "verification": "Short 1-line logic check",
  "mistakeAnalysis": ${studentAttempt ? '"Feedback on attempt"' : 'null'}
}`.trim();
        break;

      case 'interactive_sim':
        systemInstruction = `
You are FinSpace AI in INTERACTIVE GAME & SIMULATION mode. THIS IS NOT AN MCQ QUIZ!
Course: ${courseTitle}
${langInstruction}
${NO_MARKDOWN_RULE}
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
        systemInstruction = `You are FinSpace AI. ${langInstruction} ${NO_MARKDOWN_RULE} Return JSON with modeType:"visual_notes", title, definition, takeaways.`;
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
