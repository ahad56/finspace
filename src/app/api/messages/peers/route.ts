import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    const adminDb = getAdminDb();

    const snap = await adminDb
      .collection('users')
      .where('status', '==', 'active')
      .limit(250)
      .get();

    const peers = snap.docs
      .map((d) => d.data())
      .filter((u) => u.uid !== actor.uid)
      .map((u) => ({
        uid: u.uid,
        fullName: u.fullName,
        studentId: u.studentId,
        role: u.role,
        departmentId: u.departmentId,
        currentSemesterId: u.currentSemesterId,
        photoURL: u.photoURL || '',
        funOptOut: Boolean(u.funOptOut),
      }));

    return NextResponse.json({ peers });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load contacts';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 400 });
  }
}
