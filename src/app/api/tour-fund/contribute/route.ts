import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const adminDb = getAdminDb();
    const actor = await requireActor(req, 'tour_fund.add_contribution');
    const { targetUid, amount, month, paymentDate, reference, note } = await req.json();

    const parsedAmount = Number(amount);
    if (!targetUid || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ error: 'Valid student and positive amount required.' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}$/.test(month) || !reference?.trim()) {
      return NextResponse.json({ error: 'Valid YYYY-MM month and unique reference required.' }, { status: 400 });
    }

    const cleanRef = reference.trim().toUpperCase();

    const result = await adminDb.runTransaction(async (tx) => {
      const studentSnap = await tx.get(adminDb.doc(`users/${targetUid}`));
      if (!studentSnap.exists) throw new Error('STUDENT_NOT_FOUND');
      const student = studentSnap.data()!;
      const semId = student.currentSemesterId || 'Y1-S1';

      if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(semId)) {
        throw new Error('FORBIDDEN_SEMESTER');
      }

      const refLockDoc = adminDb.doc(`tour_ref_locks/${cleanRef}`);
      if ((await tx.get(refLockDoc)).exists) throw new Error('DUPLICATE_REFERENCE');

      const dueId = `${targetUid}_${month}`;
      const dueRef = adminDb.doc(`tour_dues/${dueId}`);
      const dueSnap = await tx.get(dueRef);

      const summaryRef = adminDb.doc(`tour_fund_summary/${semId}`);
      const summarySnap = await tx.get(summaryRef);

      const prevDue = dueSnap.exists ? dueSnap.data()! : null;
      const expectedAmount = prevDue?.expectedAmount ?? 0;
      const newPaid = (prevDue?.paidAmount ?? 0) + parsedAmount;
      const remaining = Math.max(0, expectedAmount - newPaid);
      const dueStatus =
        prevDue?.status === 'waived'
          ? 'waived'
          : expectedAmount > 0 && remaining === 0
          ? 'paid'
          : newPaid > 0 && remaining > 0
          ? 'partial'
          : expectedAmount === 0
          ? 'paid'
          : 'due';

      const txRef = adminDb.collection('tour_transactions').doc();
      const actorUserSnap = await tx.get(adminDb.doc(`users/${actor.uid}`));
      const actorName = actorUserSnap.data()?.fullName ?? actor.role;

      tx.set(refLockDoc, { transactionId: txRef.id, createdAt: FieldValue.serverTimestamp() });
      tx.set(txRef, {
        transactionId: txRef.id,
        userId: targetUid,
        studentId: student.studentId,
        semesterId: semId,
        amount: parsedAmount,
        type: 'contribution',
        month,
        paymentDate,
        reference: cleanRef,
        note: note?.trim() ?? '',
        status: 'completed',
        createdByUid: actor.uid,
        createdByName: actorName,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        dueRef,
        {
          dueId,
          userId: targetUid,
          studentId: student.studentId,
          semesterId: semId,
          month,
          expectedAmount,
          paidAmount: newPaid,
          remainingAmount: remaining,
          dueDate: prevDue?.dueDate ?? `${month}-10`,
          status: dueStatus,
          lastPaymentDate: paymentDate,
          updatedAt: FieldValue.serverTimestamp(),
          updatedByUid: actor.uid,
        },
        { merge: true }
      );

      const prevTotalContrib = summarySnap.exists ? summarySnap.data()!.totalContributions : 0;
      const prevExpenses = summarySnap.exists ? summarySnap.data()!.totalExpenses : 0;
      const nextTotalContrib = prevTotalContrib + parsedAmount;

      tx.set(
        summaryRef,
        {
          semesterId: semId,
          totalContributions: nextTotalContrib,
          totalExpenses: prevExpenses,
          availableBalance: nextTotalContrib - prevExpenses,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const notifRef = adminDb.collection('notifications').doc();
      tx.set(notifRef, {
        id: notifRef.id,
        userId: targetUid,
        category: 'tour_fund',
        title: `Tour Fund Payment Recorded (${month})`,
        message: `৳${parsedAmount.toLocaleString()} credited. Remaining due: ৳${remaining.toLocaleString()}.`,
        link: '/tour-fund',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      const auditRef = adminDb.collection('audit_logs').doc();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'TOUR_CONTRIBUTION_ADDED',
        targetCollection: 'tour_transactions',
        targetId: txRef.id,
        before: prevDue ? { paidAmount: prevDue.paidAmount, remainingAmount: prevDue.remainingAmount } : null,
        after: { amount: parsedAmount, newPaid, remaining, dueStatus, reference: cleanRef },
        createdAt: FieldValue.serverTimestamp(),
      });

      return { transactionId: txRef.id, newPaid, remaining, dueStatus };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed';
    const code = msg === 'DUPLICATE_REFERENCE' ? 409 : msg.startsWith('FORBIDDEN') ? 403 : 400;
    return NextResponse.json({ error: msg }, { status: code });
  }
}
