import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTHLY_AMOUNT = 350;

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.view_reports');
    const month = req.nextUrl.searchParams.get('month') || '';
    if (!MONTH_RE.test(month)) {
      return NextResponse.json({ error: 'Invalid month format. Expected YYYY-MM.' }, { status: 400 });
    }

    const db = getAdminDb();
    const [usersSnap, duesSnap] = await Promise.all([
      db.collection('users').where('role', '==', 'student').where('status', '==', 'active').get(),
      db.collection('tour_dues').where('month', '==', month).get(),
    ]);

    const users = usersSnap.docs
      .map((doc) => ({ uid: doc.id, ...(doc.data() as Record<string, any>) }))
      .filter((u) => actor.role === 'super_admin' || actor.assignedSemesterIds?.includes(u.currentSemesterId))
      .sort((a, b) => {
        const idCmp = String(a.studentId || '').localeCompare(String(b.studentId || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (idCmp !== 0) return idCmp;
        return String(a.fullName || '').localeCompare(String(b.fullName || ''));
      });

    const dues: Record<string, Record<string, any>> = {};
    duesSnap.docs.forEach((doc) => {
      const data = doc.data();
      dues[data.userId] = data;
    });

    const students = users.map((u, idx) => {
      const dueData = dues[u.uid];
      const status = dueData?.status || 'due';
      const paidAmount = dueData?.paidAmount ?? 0;
      const expectedAmount = dueData?.expectedAmount ?? MONTHLY_AMOUNT;
      return {
        serial: idx + 1,
        uid: u.uid,
        fullName: u.fullName || 'Unnamed student',
        studentId: u.studentId || '',
        currentSemesterId: u.currentSemesterId || 'Y1-S1',
        due: {
          status,
          paidAmount,
          expectedAmount,
        },
      };
    });

    const collectedStudents = students.filter((s) => s.due.status === 'paid').length;
    const totalStudents = students.length;
    const dueStudents = totalStudents - collectedStudents;
    const monthlyCollectionAmount = students.reduce(
      (sum, s) => sum + (s.due.status === 'paid' ? MONTHLY_AMOUNT : 0),
      0
    );

    return NextResponse.json({
      month,
      monthlyAmount: MONTHLY_AMOUNT,
      summary: {
        totalStudents,
        collectedStudents,
        dueStudents,
        monthlyCollectionAmount,
      },
      students,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load monthly checklist.';
    const code = msg === 'UNAUTHORIZED' ? 401 : msg.startsWith('FORBIDDEN') ? 403 : 400;
    return NextResponse.json({ error: msg }, { status: code });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.manage_dues');
    const { targetUid, month, paid } = await req.json();

    if (!targetUid || typeof month !== 'string' || !MONTH_RE.test(month) || typeof paid !== 'boolean') {
      return NextResponse.json({ error: 'Student, valid YYYY-MM month, and paid boolean are required.' }, { status: 400 });
    }

    const db = getAdminDb();
    const userRef = db.doc(`users/${targetUid}`);
    const dueId = `${targetUid}_${month}`;
    const dueRef = db.doc(`tour_dues/${dueId}`);
    const txId = `chk_${targetUid}_${month}`;
    const txRef = db.doc(`tour_transactions/${txId}`);
    const actorUserRef = db.doc(`users/${actor.uid}`);

    const result = await db.runTransaction(async (tx) => {
      const [userSnap, dueSnap, txSnap, actorUserSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(dueRef),
        tx.get(txRef),
        tx.get(actorUserRef),
      ]);

      if (!userSnap.exists) throw new Error('STUDENT_NOT_FOUND');
      const student = userSnap.data()!;
      if (student.role !== 'student' || student.status !== 'active') {
        throw new Error('ACTIVE_STUDENT_REQUIRED');
      }

      const semesterId = student.currentSemesterId || 'Y1-S1';
      if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(semesterId)) {
        throw new Error('FORBIDDEN_SEMESTER');
      }

      const summaryRef = db.doc(`tour_fund_summary/${semesterId}`);
      const summarySnap = await tx.get(summaryRef);

      const prevDue = dueSnap.exists ? dueSnap.data()! : null;
      const prevTx = txSnap.exists ? txSnap.data()! : null;
      const actorName = actorUserSnap.data()?.fullName ?? actor.role;
      const paymentDate = new Date().toISOString().slice(0, 10);

      const prevTotalContrib = summarySnap.exists ? Number(summarySnap.data()!.totalContributions ?? 0) : 0;
      const prevExpenses = summarySnap.exists ? Number(summarySnap.data()!.totalExpenses ?? 0) : 0;

      if (paid) {
        // Idempotency guard: if already paid for this month, do not double-credit
        const alreadyPaid =
          (prevDue?.status === 'paid' && Number(prevDue?.paidAmount ?? 0) >= MONTHLY_AMOUNT) ||
          prevTx?.status === 'completed';

        if (alreadyPaid) {
          return {
            status: 'paid' as const,
            paidAmount: prevDue?.paidAmount ?? MONTHLY_AMOUNT,
            remainingAmount: 0,
            delta: 0,
            idempotent: true,
            semesterId,
            availableBalance: prevTotalContrib - prevExpenses,
          };
        }

        const alreadyPaidPartial = Number(prevDue?.paidAmount ?? 0);
        const delta = Math.max(0, MONTHLY_AMOUNT - alreadyPaidPartial);
        const cleanRef = `CHK-${String(student.studentId || targetUid.slice(0, 6)).toUpperCase()}-${month}`;

        if (delta > 0) {
          tx.set(txRef, {
            transactionId: txId,
            userId: targetUid,
            studentId: student.studentId || '',
            semesterId,
            amount: delta,
            type: 'contribution',
            month,
            paymentDate,
            reference: cleanRef,
            note: `Monthly Tour Fund Checklist (${month})`,
            status: 'completed',
            source: 'monthly_checklist',
            createdByUid: actor.uid,
            createdByName: actorName,
            createdAt: prevTx?.createdAt ?? FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });

          const nextTotalContrib = prevTotalContrib + delta;
          tx.set(
            summaryRef,
            {
              semesterId,
              totalContributions: nextTotalContrib,
              totalExpenses: prevExpenses,
              availableBalance: nextTotalContrib - prevExpenses,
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
            studentId: student.studentId || '',
            semesterId,
            month,
            expectedAmount: MONTHLY_AMOUNT,
            paidAmount: MONTHLY_AMOUNT,
            remainingAmount: 0,
            dueDate: prevDue?.dueDate || `${month}-10`,
            status: 'paid',
            lastPaymentDate: paymentDate,
            checklistTxId: txId,
            updatedAt: FieldValue.serverTimestamp(),
            updatedByUid: actor.uid,
          },
          { merge: true }
        );

        const notifRef = db.collection('notifications').doc();
        tx.set(notifRef, {
          id: notifRef.id,
          userId: targetUid,
          category: 'tour_fund',
          title: `Tour Fund Payment Recorded (${month})`,
          message: `৳${delta.toLocaleString()} credited via Monthly Checklist. Status: Paid.`,
          link: '/tour-fund',
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });

        const auditRef = db.collection('audit_logs').doc();
        tx.set(auditRef, {
          id: auditRef.id,
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'TOUR_MONTHLY_CHECKLIST_COLLECTED',
          targetCollection: 'tour_transactions',
          targetId: txId,
          before: {
            status: prevDue?.status || 'due',
            paidAmount: prevDue?.paidAmount || 0,
            totalContributions: prevTotalContrib,
          },
          after: {
            status: 'paid',
            paidAmount: MONTHLY_AMOUNT,
            delta,
            totalContributions: prevTotalContrib + delta,
          },
          createdAt: FieldValue.serverTimestamp(),
        });

        return {
          status: 'paid' as const,
          paidAmount: MONTHLY_AMOUNT,
          remainingAmount: 0,
          delta,
          idempotent: false,
          semesterId,
          availableBalance: prevTotalContrib + delta - prevExpenses,
        };
      } else {
        // Untick (reverse payment)
        const currentlyPaid = prevDue?.status === 'paid' || prevTx?.status === 'completed';

        if (!currentlyPaid) {
          return {
            status: 'due' as const,
            paidAmount: 0,
            remainingAmount: MONTHLY_AMOUNT,
            delta: 0,
            idempotent: true,
            semesterId,
            availableBalance: prevTotalContrib - prevExpenses,
          };
        }

        // Only reverse the amount that was actually recorded in the checklist transaction
        const reverseAmount =
          prevTx?.status === 'completed' ? Number(prevTx.amount ?? MONTHLY_AMOUNT) : 0;

        if (prevTx && prevTx.status === 'completed') {
          tx.set(
            txRef,
            {
              status: 'reversed',
              reversedAt: FieldValue.serverTimestamp(),
              reversedByUid: actor.uid,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        const nextTotalContrib = Math.max(0, prevTotalContrib - reverseAmount);
        if (reverseAmount > 0) {
          tx.set(
            summaryRef,
            {
              semesterId,
              totalContributions: nextTotalContrib,
              totalExpenses: prevExpenses,
              availableBalance: nextTotalContrib - prevExpenses,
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
            studentId: student.studentId || '',
            semesterId,
            month,
            expectedAmount: MONTHLY_AMOUNT,
            paidAmount: 0,
            remainingAmount: MONTHLY_AMOUNT,
            dueDate: prevDue?.dueDate || `${month}-10`,
            status: 'due',
            updatedAt: FieldValue.serverTimestamp(),
            updatedByUid: actor.uid,
          },
          { merge: true }
        );

        const notifRef = db.collection('notifications').doc();
        tx.set(notifRef, {
          id: notifRef.id,
          userId: targetUid,
          category: 'tour_fund',
          title: `Tour Fund Payment Reversed (${month})`,
          message: `৳${reverseAmount.toLocaleString()} checklist payment for ${month} was reversed. Status: Due.`,
          link: '/tour-fund',
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });

        const auditRef = db.collection('audit_logs').doc();
        tx.set(auditRef, {
          id: auditRef.id,
          actorUid: actor.uid,
          actorRole: actor.role,
          action: 'TOUR_MONTHLY_CHECKLIST_REVERSED',
          targetCollection: 'tour_transactions',
          targetId: txId,
          before: {
            status: prevDue?.status || 'paid',
            paidAmount: prevDue?.paidAmount || MONTHLY_AMOUNT,
            totalContributions: prevTotalContrib,
          },
          after: {
            status: 'due',
            paidAmount: 0,
            reversedAmount: reverseAmount,
            totalContributions: nextTotalContrib,
          },
          createdAt: FieldValue.serverTimestamp(),
        });

        return {
          status: 'due' as const,
          paidAmount: 0,
          remainingAmount: MONTHLY_AMOUNT,
          delta: -reverseAmount,
          idempotent: false,
          semesterId,
          availableBalance: nextTotalContrib - prevExpenses,
        };
      }
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update payment status.';
    const code = msg.startsWith('FORBIDDEN') ? 403 : msg === 'UNAUTHORIZED' ? 401 : 400;
    return NextResponse.json({ error: msg }, { status: code });
  }
}
