import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const ANALYZE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

interface InputDocument {
  title: string;
  category: string;
  text: string;
}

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

    const actor = await requireActor(req);
    const adminDb = getAdminDb();
    const { courseId, courseName, examType, documents, outputLanguage = 'en' } =
      (await req.json()) as {
        courseId?: string;
        courseName: string;
        examType: 'Midterm 1' | 'Midterm 2' | 'Final Examination';
        documents: InputDocument[];
        outputLanguage?: 'en' | 'bn' | 'mix';
      };

    if (!courseName || !examType || !Array.isArray(documents) || documents.length === 0) {
      return NextResponse.json(
        { error: 'Please select a course, exam type, and at least one readable document.' },
        { status: 400 }
      );
    }

    const combinedDocs = documents
      .map((d, idx) => {
        const truncated = d.text.slice(0, Math.floor(240000 / documents.length));
        return `=== DOCUMENT ${idx + 1}: "${d.title}" [Category: ${d.category}] ===\n${truncated}`;
      })
      .join('\n\n');

    const langRule =
      outputLanguage === 'bn'
        ? 'Write explanations and analysis notes in clear Bengali (বাংলা), keeping formal university question wording accurate.'
        : outputLanguage === 'mix'
        ? 'Keep exam questions in clean academic English and add brief helpful Bengali explanations where useful.'
        : 'Write the complete analysis in clear, formal academic English.';

    const systemInstruction = `
You are FinSpace Question Analyzer, an advanced university examination question analysis engine.
Analyze ALL provided documents TOGETHER (cross-document comparison).
Selected Course: ${courseName}
Selected Examination: ${examType}
${langRule}

INTERNAL ANALYSIS PROCESS:
1. SOURCE PRIORITY:
   - Teacher's Lecture Slides & Notes: Primary authority for course content, terminology, and emphasis.
   - Question Bank: Primary reference for previous questions, repetition frequency, and wording patterns.
   - Syllabus: Authority for ${examType} scope and relevant chapters.
   - Reference Books: Supplementary conceptual support.
   Do NOT mark an out-of-syllabus topic as important unless supported by relevant teaching materials.
2. PATTERN DETECTION:
   - Group slightly reworded versions of the same question together (do NOT double-count as separate questions).
   - Detect repeated previous questions, teacher-emphasized topics, and important numericals.
3. EXAM SCOPE FILTERING (${examType}):
   - Midterm 1: Focus ONLY on early/first-midterm syllabus chapters & topics.
   - Midterm 2: Focus ONLY on second-midterm syllabus chapters & topics.
   - Final Examination: Cover the full final exam syllabus across relevant chapters.
4. IMPORTANCE CLASSIFICATION:
   - "very_important": Strong evidence from repeated previous exams, teacher emphasis, or multiple supporting documents.
   - "important": Strongly supported by lecture materials, syllabus, or question bank patterns.
   - "moderately_important": Reasonable exam value with moderate evidence.
   - "additional_practice": Helpful conceptual/practice value with lower exam priority.
5. POTENTIAL NEW QUESTIONS:
   - Generate realistic potential new questions strictly grounded in the provided lecture slides/notes—clearly separated and never claimed as guaranteed.
6. STRICT HONESTY & CLEAN TEXT:
   - NEVER fabricate previous exam years, repetition counts, or page numbers! If unavailable in the text, set previousYears to null, repetitionCount to null, and sourceLocation to "Unavailable".
   - NEVER use #, ##, *, **, $, or raw Markdown/LaTeX signs inside text values.

Return ONLY valid JSON matching this EXACT schema:
{
  "overview": {
    "courseName": "${courseName}",
    "examType": "${examType}",
    "totalDocuments": ${documents.length},
    "totalQuestionsIdentified": 0,
    "importantTopicsCount": 0,
    "repeatedQuestionsCount": 0,
    "scopeNote": "Brief explanation of chapters/scope covered for ${examType}"
  },
  "importantQuestions": [
    {
      "number": 1,
      "question": "Complete clean exam question",
      "chapter": "Chapter name or 'General'",
      "importance": "very_important",
      "sourceDocument": "Exact document title",
      "sourceLocation": "Page X / Section name, or 'Unavailable'",
      "previousYears": "e.g. 2022, 2024 (only if verified in docs, else null)",
      "repetitionCount": 2,
      "whyImportant": "Evidence-based reason why this question matters"
    }
  ],
  "potentialNewQuestions": [
    {
      "number": 1,
      "question": "AI-generated potential new question grounded in material",
      "chapter": "Relevant chapter",
      "supportingMaterial": "Exact document title & topic",
      "reason": "Why the instructor might ask this new question"
    }
  ],
  "topicAnalysis": {
    "mostImportantChapters": ["Chapter 1"],
    "frequentlyRepeatedTopics": ["Topic 1"],
    "teacherEmphasizedTopics": ["Topic 2"],
    "numericalTopics": ["Numerical topic 1"],
    "topicsNeedingExtraPrep": ["Topic 3"]
  }
}`.trim();

    const ai = new GoogleGenAI({ apiKey });
    let rawText = '';
    let lastErr: unknown = null;

    for (const modelName of ANALYZE_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: `COMBINED STUDY DOCUMENTS:\n\n${combinedDocs}\n\nPerform complete ${examType} Question Analysis for ${courseName}.`,
          config: { systemInstruction },
        });
        rawText = res.text ?? '';
        if (rawText) break;
      } catch (err: unknown) {
        lastErr = err;
      }
    }

    if (!rawText) {
      throw lastErr instanceof Error ? lastErr : new Error('Question analysis failed.');
    }

    const analysis = extractJson(rawText);

    const savedRef = await adminDb.collection('question_analyses').add({
      userId: actor.uid,
      courseId: courseId ?? null,
      courseName,
      examType,
      documentTitles: documents.map((d) => d.title),
      analysis,
      createdAtMs: Date.now(),
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ id: savedRef.id, analysis });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Question Analyzer error.';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 500 });
  }
}
