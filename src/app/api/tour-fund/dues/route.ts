import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.manage_dues');
    const { targetUid, month, expectedAmount, dueDate, waive } = await req.json();

    const expected = Number(expectedAmount);
    if (!targetUid || !/^\d{4}-\d{2}$/.test(month) || !Number.isFinite(expected) || expected < 0) {
      return NextResponse.json({ error: 'Valid student, YYYY-MM month, and non-negative amount required.' }, { status: 400 });
    }

    const adminDb = getAdminDb();

    const result = await adminDb.runTransaction(async (tx) => {
      const studentSnap = await tx.get(adminDb.doc(`users/${targetUid}`));
      if (!studentSnap.exists) throw new Error('STUDENT_NOT_FOUND');
      const student = studentSnap.data()!;
      const semId = student.currentSemesterId || 'Y1-S1';

      if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(semId)) {
        throw new Error('FORBIDDEN_SEMESTER');
      }

      const dueId = `${targetUid}_${month}`;
      const dueRef = adminDb.doc(`tour_dues/${dueId}`);
      const dueSnap = await tx.get(dueRef);
      const prev = dueSnap.exists ? dueSnap.data()! : null;

      const paidAmount = prev?.paidAmount ?? 0;
      const remainingAmount = Math.max(0, expected - paidAmount);
      const status = waive
        ? 'waived'
        : expected > 0 && remainingAmount === 0
        ? 'paid'
        : paidAmount > 0 && remainingAmount > 0
        ? 'partial'
        : 'due';

      tx.set(
        dueRef,
        {
          dueId,
          userId: targetUid,
          studentId: student.studentId,
          semesterId: semId,
          month,
          expectedAmount: expected,
          paidAmount,
          remainingAmount,
          dueDate: dueDate || `${month}-10`,
          status,
          updatedAt: FieldValue.serverTimestamp(),
          updatedByUid: actor.uid,
        },
        { merge: true }
      );

      const auditRef = adminDb.collection('audit_logs').doc();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'TOUR_DUE_UPDATED',
        targetCollection: 'tour_dues',
        targetId: dueId,
        before: prev ? { expectedAmount: prev.expectedAmount, status: prev.status } : null,
        after: { expectedAmount: expected, remainingAmount, status },
        createdAt: FieldValue.serverTimestamp(),
      });

      return { dueId, expectedAmount: expected, remainingAmount, status };
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update monthly due';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
