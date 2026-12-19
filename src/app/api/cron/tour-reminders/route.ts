import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const adminDb = getAdminDb();
  const today = new Date().toISOString().slice(0, 10);
  const threeDaysAhead = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);

  const unpaidSnap = await adminDb
    .collection('tour_dues')
    .where('status', 'in', ['due', 'partial'])
    .limit(400)
    .get();

  let sentCount = 0;

  for (const doc of unpaidSnap.docs) {
    const due = doc.data();
    if (due.remainingAmount <= 0) continue;

    let stage: 'before' | 'on_due' | 'overdue' | null = null;
    if (today > due.dueDate) stage = 'overdue';
    else if (today === due.dueDate) stage = 'on_due';
    else if (due.dueDate <= threeDaysAhead) stage = 'before';

    if (!stage) continue;

    const sentStages: string[] = due.reminderSentStages ?? [];
    if (sentStages.includes(stage)) continue;

    const dedupeId = `tour_rem_${due.userId}_${due.month}_${stage}`;
    await adminDb.runTransaction(async (tx) => {
      const notifRef = adminDb.doc(`notifications/${dedupeId}`);
      if ((await tx.get(notifRef)).exists) return;

      tx.set(notifRef, {
        id: dedupeId,
        userId: due.userId,
        category: 'tour_fund',
        title: `Tour Fund Reminder (${due.month})`,
        message: `Expected: ৳${due.expectedAmount} | Paid: ৳${due.paidAmount} | Remaining: ৳${due.remainingAmount} | Due Date: ${due.dueDate}`,
        link: '/tour-fund',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.update(doc.ref, {
        reminderSentStages: FieldValue.arrayUnion(stage),
      });
      sentCount++;
    });
  }

  return NextResponse.json({ ok: true, sentCount });
}
