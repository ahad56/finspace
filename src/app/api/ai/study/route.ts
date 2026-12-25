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
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('drive.google.com')) {
      const idParam = u.searchParams.get('id');
      if (idParam) return 'https://drive.google.com/uc?export=download&id=' + idParam;
      const parts = u.pathname.split('/');
      const dIndex = parts.indexOf('d');
      if (dIndex !== -1 && parts[dIndex + 1]) {
        return 'https://drive.google.com/uc?export=download&id=' + parts[dIndex + 1];
      }
    }
  } catch {
    // ignore
  }
  return rawUrl;
}

const CLEAN_TEXT_RULE =
  'NEVER use #, ##, ###, *, **, $, $$, backticks, or LaTeX backslash commands (\\times, \\frac) inside JSON text values. Use normal symbols like ×, ÷, =, ^n.';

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
      primaryMode = 'study',
      prompt,
      courseId,
      materialId,
      pastedMaterialText,
      mode = 'exam_ready',
      answerStyle = 'standard',
      outputLanguage = 'mix',
      marks = 10,
      summaryType = 'Topic Summary',
      studentAttempt = '',
      funCategory = 'friendly_roast',
      selectedMemberUids = [],
      sessionHistory = [],
    } = await req.json();

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Please enter a message or question.' }, { status: 400 });
    }

    const sessionContextText =
      Array.isArray(sessionHistory) && sessionHistory.length > 0
        ? `RECENT CONVERSATION CONTEXT (${String(primaryMode).toUpperCase()}):\n${sessionHistory
            .slice(-4)
            .map((h: { prompt: string; mode: string }) => `- Previous (${h.mode}): ${h.prompt}`)
            .join('\n')}`
        : '';

    const langInstruction =
      outputLanguage === 'bn'
        ? 'LANGUAGE: Write naturally in clear, easy-to-understand Bengali (বাংলা). Preserve essential technical/math terms where needed.'
        : outputLanguage === 'mix'
        ? 'LANGUAGE (BANGLA + ENGLISH MIX): Explain warmly in natural Bengali while preserving key technical English terms accurately; keep formal English exam answers clean when requested.'
        : 'LANGUAGE: Write clearly in standard English.';

    let systemInstruction = '';
    let userParts = '';
    const availableSources: string[] = [];
    let historyModeLabel = String(mode);

    // =========================================================
    // EXPERIENCE 2: INDEPENDENT AI (General-Purpose Assistant)
    // =========================================================
    if (primaryMode === 'independent') {
      historyModeLabel = 'independent';
      systemInstruction = `
You are FinSpace Independent AI — a friendly, smart, general-purpose conversational assistant.
The user is NOT necessarily asking an academic exam question. They may ask about general knowledge, technology, coding, creative writing, poetry, songs, social media captions, riddles, jokes, everyday life, or casual conversation.
${langInstruction}
${CLEAN_TEXT_RULE}
RULES:
1. Do NOT force academic exam formatting, course context, or textbook definitions onto casual/general questions.
2. Adapt your tone and length naturally to match the user's question (short for quick queries, rich/creative for stories/poems/code).
3. Maintain safe, respectful boundaries.
Return ONLY valid JSON:
{
  "modeType": "independent",
  "title": "Short natural title for the topic",
  "reply": "Your complete natural response here (clean paragraphs or numbered lines without markdown # or * symbols)",
  "highlights": ["Optional 1-3 quick bullets or tips if helpful, else empty array"]
}`.trim();

      userParts = [sessionContextText, `USER MESSAGE:\n${prompt.trim()}`]
        .filter(Boolean)
        .join('\n\n');
    }
    // =========================================================
    // EXPERIENCE 3: FUN AI (Batch / Semester Entertainment)
    // =========================================================
    else if (primaryMode === 'fun') {
      historyModeLabel = `fun_${funCategory}`;
      const uids: string[] = Array.isArray(selectedMemberUids)
        ? selectedMemberUids.slice(0, 8).map(String)
        : [];

      const memberDocs = await Promise.all(
        uids.map((uid) => adminDb.doc(`users/${uid}`).get())
      );

      const verifiedMembers = memberDocs
        .filter((snap) => snap.exists && snap.data()?.status === 'active' && !snap.data()?.funOptOut)
        .map((snap) => ({
          uid: snap.id,
          name: String(snap.data()!.fullName),
        }));

      if (verifiedMembers.length === 0) {
        return NextResponse.json(
          { error: 'Please select at least one registered member who has not opted out of Fun AI.' },
          { status: 400 }
        );
      }

      const memberNamesList = verifiedMembers.map((m) => m.name).join(', ');

      systemInstruction = `
You are FinSpace Fun AI — a lighthearted, witty, friendly campus entertainment generator for university classmates.
Selected Registered Classmates: ${memberNamesList}
Fun Category: ${funCategory}
${langInstruction}
${CLEAN_TEXT_RULE}

STRICT SAFETY & RESPECT RULES (MANDATORY):
1. Keep humor 100% friendly, clean, and lighthearted (like funny campus moments, forgetting calculators, coffee addiction, last-minute exam cramming, sleepy morning lectures, group project chaos, or tour bus karaoke).
2. NEVER generate bullying, serious humiliation, harassment, discrimination, private/sensitive personal info, or jokes targeting physical appearance, health, family, or religion.
3. Clearly frame everything as playful fictional humor — NEVER present fictional jokes as real facts about the student.
4. For "group_fun", write an entertaining multi-person dialogue between the selected members!

Return ONLY valid JSON:
{
  "modeType": "fun_ai",
  "category": "${funCategory}",
  "title": "Playful title featuring ${memberNamesList}",
  "participants": ${JSON.stringify(verifiedMembers.map((m) => m.name))},
  "content": "The main friendly roast, funny Q&A answer, or humorous fictional situation",
  "dialogue": [
    { "speaker": "Member Name", "line": "Funny line (use ONLY for group_fun or fun skits, else empty array)" }
  ],
  "disclaimer": "Friendly Fictional Humor — Created just for fun among FinSpace classmates."
}`.trim();

      userParts = [
        sessionContextText,
        `FUN PROMPT (${funCategory}) involving [${memberNamesList}]:\n${prompt.trim()}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    // =========================================================
    // EXPERIENCE 1: STUDY AI (6 Academic Tools + Answer Styles)
    // =========================================================
    else {
      // Backward compatibility: if old caller passes mode='eli10' or 'visual_notes', honor it smoothly!
      const effectiveStyle =
        mode === 'eli10'
          ? 'eli10'
          : mode === 'visual_notes'
          ? 'visual_notes'
          : answerStyle;

      const effectiveTool =
        mode === 'eli10' || mode === 'visual_notes' ? 'exam_ready' : mode;

      historyModeLabel =
        effectiveStyle !== 'standard' && effectiveTool !== 'interactive_sim'
          ? `${effectiveTool}_${effectiveStyle}`
          : effectiveTool;

      let courseTitle = 'BBA / Finance & Banking';
      if (courseId) {
        const cSnap = await adminDb.doc(`courses/${courseId}`).get();
        if (cSnap.exists) courseTitle = `${cSnap.data()!.code} — ${cSnap.data()!.title}`;
      }

      let teacherContext = '';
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
              // handled below
            }
          }

          if (textSnap.exists) {
            availableSources.push(title);
            const allPages = (textSnap.data()!.pages ?? []) as { pageNumber: number; text: string }[];
            const topPages = selectRelevantPages(allPages, prompt);
            teacherContext = topPages
              .map((p) => `[Source: ${title} | Page ${p.pageNumber}]\n${p.text}`)
              .join('\n\n');
          } else if (effectiveTool === 'materials_based' && !pastedMaterialText?.trim()) {
            return NextResponse.json(
              {
                error: `Could not read "${title}". Set Google Drive sharing to "Anyone with the link", click "Index for AI" on Materials, or paste notes below.`,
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

      // 1) Interactive Simulation Tool (Standalone experience)
      if (effectiveTool === 'interactive_sim') {
        systemInstruction = `
You are FinSpace AI in INTERACTIVE LEARNING SIMULATION mode (NOT an MCQ quiz).
Course: ${courseTitle}
${langInstruction}
${CLEAN_TEXT_RULE}
Build a realistic, scenario-based academic simulation (e.g., Capital Budgeting decision, Investment allocation, Bank credit decision, Business decision, or Economic policy) where students make choices, observe consequences, experiment with variables, and review a Completion Report.
Return ONLY valid JSON:
{
  "modeType": "interactive_sim",
  "conceptTitle": "Simulation Title",
  "simType": "Real-Life Decision & Quantitative Model",
  "role": "Your Role (e.g. Financial Manager)",
  "objective": "Clear mission objective",
  "scenarioSetup": "Realistic scenario",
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
    "learningRecap": "Concise recap"
  }
}
CRITICAL for simulator.formula: Use ONLY keys in variables[], numbers, and + - * / ^ ().`.trim();
      }
      // 2) Topic-Adaptive ELI10 Answer Style (Across Study AI tools)
      else if (effectiveStyle === 'eli10') {
        systemInstruction = `
You are FinSpace AI using the TOPIC-ADAPTIVE ELI10 EXPLANATION ENGINE.
Course: ${courseTitle} | Active Tool Context: ${effectiveTool}
${langInstruction}
${CLEAN_TEXT_RULE}

CRITICAL TOPIC-ADAPTIVE TEACHING RULES:
1. Inspect the EXACT subject & concept first—NEVER force one fixed template or repeat the same ৳1,000 story across unrelated topics!
   - Financial Management: realistic business, investment, or cashflow situation.
   - Economics: markets, consumers, prices, or everyday economic trade-offs.
   - Mathematics: intuitive step-by-step calculations without forced fiction.
   - Statistics: real numerical example / mini dataset table and clear interpretation.
   - Banking: practical bank operations, deposits, loans, or credit workflows.
   - Business Law: short hypothetical legal case and how the legal principle applies.
   - Management: workplace, team, or organizational scenario.
   - Abstract concepts: crisp comparison or analogy.
2. Start with the most suitable introduction for THIS specific topic.
3. Introduce academic terminology gradually while keeping full technical/math accuracy.
4. Adjust depth/length naturally to the topic's complexity and ${marks} Marks if exam-oriented.
5. Finish with: What it means, a Topic-Specific Simple Example, and the Most Important Thing to Remember.
6. If the user is asking an academic/exam question, also include a clean academic English examAnswerEnglish at the end.

Return ONLY valid JSON:
{
  "modeType": "eli10_adaptive",
  "title": "Topic Title",
  "subjectAngle": "Detected subject & teaching approach (e.g., Banking Operations / Applied Statistics / Financial Management)",
  "opening": "Topic-tailored intuitive introduction (no generic template!)",
  "steps": [
    { "heading": "Concept / Step Heading", "detail": "Clear intuitive explanation", "example": "Optional number, mini calculation, or case detail (or null)" }
  ],
  "miniTable": { "title": "Optional mini dataset/table if Statistics or comparison helps, else null", "headers": ["Col1", "Col2"], "rows": [["v1", "v2"]] },
  "whatItMeans": "Clear concise summary of what it actually means",
  "simpleExample": "Topic-specific realistic example (NOT repeated boilerplate!)",
  "mostImportant": "The single most important takeaway to remember",
  "examAnswerEnglish": "Clean, formal academic English exam-ready paragraph (or null if pure casual math step)"
}`.trim();
      }
      // 3) Visual Notes Answer Style (Flowcharts, Mind Maps, Tables)
      else if (effectiveStyle === 'visual_notes') {
        systemInstruction = `
You are FinSpace AI in VISUAL NOTES answer format.
Course: ${courseTitle} | Active Tool Context: ${effectiveTool}
${langInstruction}
${CLEAN_TEXT_RULE}
Choose ONLY the visual formats that genuinely fit the topic (flowchart, mindMap branches, comparisonTable, formula). Do NOT force irrelevant diagrams if a table or mind map fits better—set unused visual fields to null.
Return ONLY valid JSON:
{
  "modeType": "visual_notes",
  "title": "Topic Title",
  "definition": "Concise 1-2 sentence academic definition",
  "diagram": { "title": "Process Flowchart (or null if not a sequence)", "nodes": [{ "label": "Node", "detail": "Short meaning" }] },
  "mindMap": [{ "branch": "Main Branch", "points": ["Point 1", "Point 2"] }],
  "comparisonTable": { "title": "Optional Comparison / Classification Table (or null)", "headers": ["Basis", "A", "B"], "rows": [["Item", "Val A", "Val B"]] },
  "formula": { "expression": "Formula or null", "variables": [{ "symbol": "X", "meaning": "Meaning" }] },
  "takeaways": ["Key revision point 1", "Key revision point 2"]
}`.trim();
      }
      // 4) Standard Tool-Specific Modes
      else {
        switch (effectiveTool) {
          case 'math_solver':
            systemInstruction = `
You are FinSpace AI in MATHEMATICAL & STATISTICAL PROBLEM SOLVER mode.
Course: ${courseTitle}
${langInstruction}
${CLEAN_TEXT_RULE}
Follow the 5-step exam structure: Given -> Required -> Formula -> Step-by-Step Solution (never skipping key operations; include table or graph when helpful) -> Final Answer.
${studentAttempt ? `The student attempted: "${studentAttempt}". Identify exact mistakes in "mistakeAnalysis".` : ''}
Return ONLY valid JSON:
{
  "modeType": "math_solver",
  "title": "Problem Title",
  "missingInfoNotice": null,
  "given": [{ "symbol": "Present Value (PV)", "value": "৳10,000" }],
  "toFind": "Future Value (FV) = ?",
  "formula": "FV = PV × (1 + r)^n",
  "whyFormula": "Short reason why this formula applies",
  "table": null,
  "graph": null,
  "calculations": [
    { "step": "1", "expression": "FV = 10,000 × (1 + 0.10)^3", "note": "Substitute values" },
    { "step": "2", "expression": "= 10,000 × 1.331", "note": null },
    { "step": "3", "expression": "= ৳13,310", "note": null }
  ],
  "finalAnswer": "FV = ৳13,310",
  "verification": "Quick accuracy check",
  "mistakeAnalysis": ${studentAttempt ? '"Exact feedback on attempt"' : 'null'}
}`.trim();
            break;

          case 'materials_based':
            systemInstruction = `
You are FinSpace AI in SLIDE / NOTE ASSISTANT mode.
Course: ${courseTitle}
${langInstruction}
${CLEAN_TEXT_RULE}
Prioritize ONLY the provided study materials. Preserve exact terminology and cite [Source / Page X]. Do not silently introduce outside facts; put any extra clarification ONLY in "supplementaryNote".
Return ONLY valid JSON:
{
  "modeType": "materials_based",
  "title": "Topic from Material",
  "sourceName": "Exact source name",
  "foundInSource": true,
  "missingNotice": "",
  "directAnswer": "Faithful explanation strictly reflecting the material with citations",
  "preservedTerms": [{ "term": "Original Term", "sourceMeaning": "Exact definition per material" }],
  "supplementaryNote": "Optional clearly labeled outside clarification, or null",
  "citations": ["Source Name / Page X"]
}`.trim();
            break;

          case 'question_bank':
            systemInstruction = `
You are FinSpace AI in QUESTION BANK SOLVER mode (${marks} Marks).
Course: ${courseTitle}
${outputLanguage === 'bn' ? 'Write in formal academic Bangla.' : 'Write in formal academic English.'}
${CLEAN_TEXT_RULE}
Return ONLY valid JSON:
{
  "modeType": "question_bank",
  "title": "Identified Question",
  "marks": ${Number(marks) || 10},
  "chapter": "Relevant Course Chapter",
  "examYear": null,
  "introduction": "Direct definition / opening",
  "sections": [{ "heading": "1. Heading", "points": ["Concise exam-ready explanation"] }],
  "formula": "Optional formula or null",
  "conclusion": "Brief conclusion or null"
}`.trim();
            break;

          case 'smart_summary':
            systemInstruction = `
You are FinSpace AI in SMART SUMMARY mode (${summaryType}).
Course: ${courseTitle}
${langInstruction}
${CLEAN_TEXT_RULE}
Return ONLY valid JSON:
{
  "modeType": "smart_summary",
  "title": "Summary Title",
  "summaryType": "${summaryType}",
  "coreDefinitions": [{ "term": "Concept", "definition": "Essential definition" }],
  "formulas": ["Formula 1 = ..."],
  "keyPoints": ["Revision bullet 1", "Revision bullet 2"],
  "examples": ["Concise example"],
  "examHighlights": ["Most exam-important cue"]
}`.trim();
            break;

          default: // exam_ready
            systemInstruction = `
You are FinSpace AI in EXAM READY ANSWER mode for ${marks} MARKS.
Course: ${courseTitle}
${outputLanguage === 'bn' ? 'Write in formal academic Bangla.' : 'Write strictly in formal academic English ready for a university answer script.'}
${CLEAN_TEXT_RULE}
Adapt depth strictly for ${marks} Marks (2: 2-4 crisp sentences, 3: brief def+points, 5: def+3-4 points, 7: detailed points+example, 10: comprehensive university answer with intro, points, formula/example & conclusion).
Return ONLY valid JSON:
{
  "modeType": "exam_ready",
  "title": "Question / Topic Heading",
  "marks": ${Number(marks) || 10},
  "introduction": "Definition / Introduction",
  "sections": [{ "heading": "1. Point Heading", "points": ["Focused academic paragraph"] }],
  "formula": "Optional relevant formula or null",
  "example": "Relevant example if helpful, else null",
  "conclusion": "Concise formal conclusion (null for 2 or 3 marks)"
}`.trim();
        }
      }

      userParts = [
        sessionContextText,
        teacherContext ? `SELECTED ACADEMIC MATERIAL:\n${teacherContext}` : '',
        `STUDENT REQUEST:\n${prompt.trim()}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }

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
      parsed =
        primaryMode === 'independent'
          ? { modeType: 'independent', title: prompt.trim(), reply: rawText, highlights: [] }
          : { modeType: 'fallback', title: prompt.trim(), rawText };
    }

    const savedRef = await adminDb.collection('ai_history').add({
      userId: actor.uid,
      courseId: courseId ?? null,
      materialId: materialId ?? null,
      primaryMode,
      mode: historyModeLabel,
      prompt: prompt.trim(),
      answer: JSON.stringify(parsed),
      sourcesUsed: availableSources,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      id: savedRef.id,
      result: parsed,
      sourcesUsed: availableSources,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'FinSpace AI error.';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 500 });
  }
}
