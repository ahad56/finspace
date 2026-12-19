import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const ALLOWED_COLLECTIONS = ['departments', 'batches', 'semesters', 'courses'] as const;

export async function GET(req: NextRequest) {
  try {
    await requireActor(req);
    const adminDb = getAdminDb();

    const [depts, batches, semesters, courses] = await Promise.all([
      adminDb.collection('departments').limit(100).get(),
      adminDb.collection('batches').limit(100).get(),
      adminDb.collection('semesters').limit(100).get(),
      adminDb.collection('courses').limit(200).get(),
    ]);

    return NextResponse.json({
      departments: depts.docs.map((d) => ({ id: d.id, ...d.data() })),
      batches: batches.docs.map((d) => ({ id: d.id, ...d.data() })),
      semesters: semesters.docs.map((d) => ({ id: d.id, ...d.data() })),
      courses: courses.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load academic structure';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    if (actor.role !== 'super_admin') {
      return NextResponse.json({ error: 'Only Super Admin can manage academic structure.' }, { status: 403 });
    }

    const { type, data } = await req.json();
    if (!ALLOWED_COLLECTIONS.includes(type)) {
      return NextResponse.json({ error: 'Invalid academic entity type.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docRef = data?.id
      ? adminDb.collection(type).doc(String(data.id).trim().toUpperCase())
      : adminDb.collection(type).doc();

    await docRef.set(
      {
        ...data,
        id: docRef.id,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return NextResponse.json({ id: docRef.id }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save academic item';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
