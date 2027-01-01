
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
      return NextResponse.json({ error: 'Invalid month.' }, { status: 400 });
    }

    const db = getAdminDb();

    const usersSnap = await db.collection('users')
      .where('role', '==', 'student')
      .where('status', '==', 'active')
      .get();

    const users = usersSnap.docs
      .map(doc => ({ uid: doc.id, ...doc.data() }))
      .filter((u: any) =>
        actor.role === 'super_admin' ||
        actor.assignedSemesterIds?.includes(u.currentSemesterId)
      );

    const duesSnap = await db.collection('tour_dues')
      .where('month', '==', month).get();

    const dues: Record<string, any> = {};
    duesSnap.docs.forEach(doc => {
      dues[doc.data().userId] = doc.data();
    });

    return NextResponse.json({
      students: users.map((u: any) => ({
        uid: u.uid,
        fullName: u.fullName || 'Unnamed student',
        studentId: u.studentId || '',
        currentSemesterId: u.currentSemesterId || 'Y1-S1',
        due: dues[u.uid] ? {
          status: dues[u.uid].status,
          paidAmount: dues[u.uid].paidAmount || 0,
          expectedAmount: dues[u.uid].expectedAmount || MONTHLY_AMOUNT,
        } : {
          status: 'due',
          paidAmount: 0,
          expectedAmount: MONTHLY_AMOUNT,
        },
      })),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load monthly checklist.';
    return NextResponse.json(
      { error: msg },
      { status: msg === 'UNAUTHORIZED' ? 401 : 403 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.manage_dues');
    const { targetUid, month, paid } = await req.json();

    if (!targetUid || !MONTH_RE.test(month) || typeof paid !== 'boolean') {
      return NextResponse.json({ error: 'Invalid payment information.' }, { status: 400 });
    }

    const db = getAdminDb();
    const userRef = db.doc(`users/${targetUid}`);
    const dueRef = db.doc(`tour_dues/${targetUid}_${month}`);

    const result = await db.runTransaction(async tx => {
      const userSnap = await tx.get(userRef);

      if (!userSnap.exists) throw new Error('STUDENT_NOT_FOUND');

      const student = userSnap.data()!;

      if (student.role !== 'student' || student.status !== 'active') {
        throw new Error('ACTIVE_STUDENT_REQUIRED');
      }

      const semesterId = student.currentSemesterId || 'Y1-S1';

      if (
        actor.role === 'shareholder' &&
        !actor.assignedSemesterIds?.includes(semesterId)
      ) {
        throw new Error('FORBIDDEN_SEMESTER');
      }

      const dueSnap = await tx.get(dueRef);
      const prev = dueSnap.exists ? dueSnap.data()! : {};

      const paidAmount = paid ? MONTHLY_AMOUNT : 0;
      const status = paid ? 'paid' : 'due';

      tx.set(dueRef, {
        dueId: `${targetUid}_${month}`,
        userId: targetUid,
        studentId: student.studentId || '',
        semesterId,
        month,
        expectedAmount: MONTHLY_AMOUNT,
        paidAmount,
        remainingAmount: paid ? 0 : MONTHLY_AMOUNT,
        dueDate: prev.dueDate || `${month}-10`,
        status,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: actor.uid,
      }, { merge: true });

      const auditRef = db.collection('audit_logs').doc();

      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: paid ? 'TOUR_MONTHLY_MARKED_PAID' : 'TOUR_MONTHLY_MARKED_DUE',
        targetCollection: 'tour_dues',
        targetId: `${targetUid}_${month}`,
        before: {
          status: prev.status || 'due',
          paidAmount: prev.paidAmount || 0,
        },
        after: { status, paidAmount, expectedAmount: MONTHLY_AMOUNT },
        createdAt: FieldValue.serverTimestamp(),
      });

      return { status, paidAmount, remainingAmount: paid ? 0 : MONTHLY_AMOUNT };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update payment status.';
    const code = msg.startsWith('FORBIDDEN') ? 403 : msg === 'UNAUTHORIZED' ? 401 : 400;

    return NextResponse.json({ error: msg }, { status: code });
  }
}
