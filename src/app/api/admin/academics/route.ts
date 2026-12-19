import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const ALLOWED_COLLECTIONS = ['universities', 'departments', 'batches', 'semesters', 'courses'] as const;
type AcademicCol = (typeof ALLOWED_COLLECTIONS)[number];

export async function GET(req: NextRequest) {
  try {
    await requireActor(req);
    const adminDb = getAdminDb();

    const [univs, depts, batches, semesters, courses] = await Promise.all([
      adminDb.collection('universities').limit(50).get(),
      adminDb.collection('departments').limit(100).get(),
      adminDb.collection('batches').limit(100).get(),
      adminDb.collection('semesters').limit(100).get(),
      adminDb.collection('courses').limit(250).get(),
    ]);

    return NextResponse.json({
      universities: univs.docs.map((d) => ({ id: d.id, ...d.data() })),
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

    const { type, data } = (await req.json()) as { type: AcademicCol; data: Record<string, unknown> };
    if (!ALLOWED_COLLECTIONS.includes(type)) {
      return NextResponse.json({ error: 'Invalid academic entity type.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const rawId = typeof data?.id === 'string' ? data.id.trim().toUpperCase() : '';
    const docRef = rawId ? adminDb.collection(type).doc(rawId) : adminDb.collection(type).doc();
    const existing = await docRef.get();

    await docRef.set(
      {
        ...data,
        id: docRef.id,
        updatedAt: FieldValue.serverTimestamp(),
        ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
      },
      { merge: true }
    );

    await adminDb.collection('audit_logs').add({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: existing.exists ? 'ACADEMIC_UPDATED' : 'ACADEMIC_CREATED',
      targetCollection: type,
      targetId: docRef.id,
      after: data,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ id: docRef.id, updated: existing.exists }, { status: existing.exists ? 200 : 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save academic item';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    if (actor.role !== 'super_admin') {
      return NextResponse.json({ error: 'Only Super Admin can delete academic items.' }, { status: 403 });
    }

    const { type, id } = (await req.json()) as { type: AcademicCol; id: string };
    if (!ALLOWED_COLLECTIONS.includes(type) || !id) {
      return NextResponse.json({ error: 'Valid type and id are required.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    await adminDb.collection(type).doc(id).delete();

    await adminDb.collection('audit_logs').add({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'ACADEMIC_DELETED',
      targetCollection: type,
      targetId: id,
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ deleted: id });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Delete failed';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
