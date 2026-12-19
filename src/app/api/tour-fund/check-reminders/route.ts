import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    const adminDb = getAdminDb();

    const today = new Date().toISOString().slice(0, 10);
    const threeDaysAhead = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);

    const duesSnap = await adminDb
      .collection('tour_dues')
      .where('userId', '==', actor.uid)
      .get();

    let created = 0;

    for (const docSnap of duesSnap.docs) {
      const due = docSnap.data();
      if (due.status !== 'due' && due.status !== 'partial') continue;
      if ((due.remainingAmount ?? 0) <= 0) continue;

      let stage: 'before' | 'on_due' | 'overdue' | null = null;
      if (today > due.dueDate) stage = 'overdue';
      else if (today === due.dueDate) stage = 'on_due';
      else if (due.dueDate <= threeDaysAhead) stage = 'before';

      if (!stage) continue;
      const sentStages: string[] = due.reminderSentStages ?? [];
      if (sentStages.includes(stage)) continue;

      const dedupeId = `tour_rem_${actor.uid}_${due.month}_${stage}`;
      await adminDb.runTransaction(async (tx) => {
        const notifRef = adminDb.doc(`notifications/${dedupeId}`);
        if ((await tx.get(notifRef)).exists) return;
        tx.set(notifRef, {
          id: dedupeId,
          userId: actor.uid,
          category: 'tour_fund',
          title: `Tour Fund Reminder (${due.month})`,
          message: `Expected: ৳${due.expectedAmount} | Paid: ৳${due.paidAmount} | Remaining: ৳${due.remainingAmount} | Due Date: ${due.dueDate}`,
          link: '/tour-fund',
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.update(docSnap.ref, { reminderSentStages: FieldValue.arrayUnion(stage) });
        created++;
      });
    }

    return NextResponse.json({ created });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Check failed';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
