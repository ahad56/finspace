import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.view_reports');
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month') || new Date().toISOString().slice(0, 7);
    const semesterId = searchParams.get('semesterId') || 'ALL';

    if (!/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: 'Invalid YYYY-MM month.' }, { status: 400 });
    }

    const adminDb = getAdminDb();

    const [usersSnap, duesSnap, summarySnap] = await Promise.all([
      adminDb.collection('users').where('status', '==', 'active').get(),
      adminDb.collection('tour_dues').where('month', '==', month).get(),
      adminDb.collection('tour_fund_summary').get(),
    ]);

    const students = usersSnap.docs
      .map((d) => d.data())
      .filter((u) => {
        if (u.role === 'super_admin') return false;
        if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(u.currentSemesterId)) {
          return false;
        }
        if (semesterId !== 'ALL' && u.currentSemesterId !== semesterId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')))
      .map((u) => ({
        uid: String(u.uid),
        studentId: String(u.studentId || ''),
        fullName: String(u.fullName || ''),
        currentSemesterId: String(u.currentSemesterId || ''),
        photoURL: String(u.photoURL || ''),
      }));

    const duesByUid: Record<
      string,
      {
        expectedAmount: number;
        paidAmount: number;
        remainingAmount: number;
        status: 'paid' | 'partial' | 'due' | 'waived';
        lastPaymentDate?: string;
      }
    > = {};

    duesSnap.docs.forEach((d) => {
      const data = d.data();
      duesByUid[data.userId] = {
        expectedAmount: Number(data.expectedAmount ?? 0),
        paidAmount: Number(data.paidAmount ?? 0),
        remainingAmount: Number(data.remainingAmount ?? 0),
        status: data.status || 'due',
        lastPaymentDate: data.lastPaymentDate,
      };
    });

    let overallTotalCollected = 0;
    summarySnap.docs.forEach((d) => {
      const s = d.data();
      if (semesterId === 'ALL' || s.semesterId === semesterId) {
        overallTotalCollected += Number(s.totalContributions ?? 0);
      }
    });

    return NextResponse.json({
      month,
      students,
      duesByUid,
      overallTotalCollected,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load quick sheet.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;
    const adminDb = getAdminDb();

    if (action === 'toggle_paid') {
      const actor = await requireActor(req, 'tour_fund.add_contribution');
      const { targetUid, month, amount, paid } = body as {
        targetUid: string;
        month: string;
        amount: number;
        paid: boolean;
      };

      const parsedAmount = Number(amount);
      if (!targetUid || !/^\d{4}-\d{2}$/.test(month) || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return NextResponse.json({ error: 'Valid student, month, and positive amount required.' }, { status: 400 });
      }

      const today = new Date().toISOString().slice(0, 10);

      const res = await adminDb.runTransaction(async (tx) => {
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
        const prevDue = dueSnap.exists ? dueSnap.data()! : null;

        const summaryRef = adminDb.doc(`tour_fund_summary/${semId}`);
        const summarySnap = await tx.get(summaryRef);
        const prevTotalContrib = summarySnap.exists ? Number(summarySnap.data()!.totalContributions ?? 0) : 0;
        const prevExpenses = summarySnap.exists ? Number(summarySnap.data()!.totalExpenses ?? 0) : 0;

        const actorUserSnap = await tx.get(adminDb.doc(`users/${actor.uid}`));
        const actorName = actorUserSnap.data()?.fullName ?? actor.role;

        if (paid) {
          // 1-Click Mark Paid
          const prevPaid = Number(prevDue?.paidAmount ?? 0);
          const prevExpected = Number(prevDue?.expectedAmount ?? 0);
          const addAmount =
            prevExpected > 0 && prevExpected > prevPaid
              ? prevExpected - prevPaid
              : parsedAmount;

          const newPaid = prevPaid + addAmount;
          const finalExpected = Math.max(prevExpected, newPaid);
          const autoRef = `1CLICK-${student.studentId}-${month}-${Date.now().toString().slice(-4)}`;

          const txRef = adminDb.collection('tour_transactions').doc();
          tx.set(txRef, {
            transactionId: txRef.id,
            userId: targetUid,
            studentId: student.studentId,
            semesterId: semId,
            amount: addAmount,
            type: 'contribution',
            month,
            paymentDate: today,
            reference: autoRef,
            note: '1-Click Monthly Collection',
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
              expectedAmount: finalExpected,
              paidAmount: newPaid,
              remainingAmount: 0,
              dueDate: prevDue?.dueDate ?? `${month}-10`,
              status: 'paid',
              lastPaymentDate: today,
              updatedAt: FieldValue.serverTimestamp(),
              updatedByUid: actor.uid,
            },
            { merge: true }
          );

          const nextTotal = prevTotalContrib + addAmount;
          tx.set(
            summaryRef,
            {
              semesterId: semId,
              totalContributions: nextTotal,
              totalExpenses: prevExpenses,
              availableBalance: nextTotal - prevExpenses,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          const notifRef = adminDb.collection('notifications').doc();
          tx.set(notifRef, {
            id: notifRef.id,
            userId: targetUid,
            category: 'tour_fund',
            title: `Tour Fund Paid (${month})`,
            message: `৳${addAmount.toLocaleString()} credited to your Tour Fund.`,
            link: '/tour-fund',
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          });

          return { status: 'paid', paidAmount: newPaid, remainingAmount: 0 };
        } else {
          // 1-Click Uncheck -> Revert to DUE
          const prevPaid = Number(prevDue?.paidAmount ?? 0);
          const expectedAmount = Math.max(Number(prevDue?.expectedAmount ?? 0), parsedAmount);

          if (prevPaid > 0) {
            const revRef = adminDb.collection('tour_transactions').doc();
            tx.set(revRef, {
              transactionId: revRef.id,
              userId: targetUid,
              studentId: student.studentId,
              semesterId: semId,
              amount: prevPaid,
              type: 'reversal',
              month,
              paymentDate: today,
              reference: `REV-${student.studentId}-${month}-${Date.now().toString().slice(-4)}`,
              note: 'Unchecked by Admin from 1-Click Sheet',
              status: 'reversed',
              createdByUid: actor.uid,
              createdByName: actorName,
              createdAt: FieldValue.serverTimestamp(),
            });

            const nextTotal = Math.max(0, prevTotalContrib - prevPaid);
            tx.set(
              summaryRef,
              {
                semesterId: semId,
                totalContributions: nextTotal,
                totalExpenses: prevExpenses,
                availableBalance: nextTotal - prevExpenses,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }

          tx.set(
            dueRef,
            {
              dueId,
              userId: targetUid,
              studentId: student.studentId,
              semesterId: semId,
              month,
              expectedAmount,
              paidAmount: 0,
              remainingAmount: expectedAmount,
              dueDate: prevDue?.dueDate ?? `${month}-10`,
              status: 'due',
              updatedAt: FieldValue.serverTimestamp(),
              updatedByUid: actor.uid,
            },
            { merge: true }
          );

          return { status: 'due', paidAmount: 0, remainingAmount: expectedAmount };
        }
      });

      return NextResponse.json(res);
    }

    if (action === 'sync_dues') {
      const actor = await requireActor(req, 'tour_fund.manage_dues');
      const { month, expectedAmount, semesterId = 'ALL' } = body as {
        month: string;
        expectedAmount: number;
        semesterId?: string;
      };

      const expected = Number(expectedAmount);
      if (!/^\d{4}-\d{2}$/.test(month) || !Number.isFinite(expected) || expected <= 0) {
        return NextResponse.json({ error: 'Valid month and positive expected amount required.' }, { status: 400 });
      }

      const [usersSnap, duesSnap] = await Promise.all([
        adminDb.collection('users').where('status', '==', 'active').get(),
        adminDb.collection('tour_dues').where('month', '==', month).get(),
      ]);

      const existingMap = new Map<string, FirebaseFirestore.DocumentData>();
      duesSnap.docs.forEach((d) => existingMap.set(d.data().userId, d.data()));

      const batch = adminDb.batch();
      let updatedCount = 0;

      for (const docSnap of usersSnap.docs) {
        const u = docSnap.data();
        if (u.role === 'super_admin') continue;
        if (semesterId !== 'ALL' && u.currentSemesterId !== semesterId) continue;
        if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(u.currentSemesterId)) continue;

        const existing = existingMap.get(u.uid);
        if (existing && (existing.status === 'paid' || existing.status === 'waived')) continue;

        const paidAmount = Number(existing?.paidAmount ?? 0);
        const remainingAmount = Math.max(0, expected - paidAmount);
        const status = paidAmount > 0 && remainingAmount > 0 ? 'partial' : 'due';

        const dueId = `${u.uid}_${month}`;
        batch.set(
          adminDb.doc(`tour_dues/${dueId}`),
          {
            dueId,
            userId: u.uid,
            studentId: u.studentId,
            semesterId: u.currentSemesterId || 'Y1-S1',
            month,
            expectedAmount: expected,
            paidAmount,
            remainingAmount,
            dueDate: existing?.dueDate ?? `${month}-10`,
            status,
            updatedAt: FieldValue.serverTimestamp(),
            updatedByUid: actor.uid,
          },
          { merge: true }
        );
        updatedCount++;
      }

      await batch.commit();
      return NextResponse.json({ ok: true, updatedCount });
    }

    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Operation failed.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
