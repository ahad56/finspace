
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTHLY_AMOUNT = 350;

export async function GET(req: NextRequest) {
  try {
    await requireActor(req, 'tour_fund.view_reports');

    const month = req.nextUrl.searchParams.get('month') || '';

    if (!MONTH_RE.test(month)) {
      return NextResponse.json(
        { error: 'Invalid month' },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const [usersSnap, duesSnap] = await Promise.all([
      db.collection('users')
        .where('role', '==', 'student')
        .where('status', '==', 'active')
        .get(),

      db.collection('tour_dues')
        .where('month', '==', month)
        .get()
    ]);

    const dues: Record<string, any> = {};

    duesSnap.docs.forEach(doc => {
      const data = doc.data();
      if (data.userId) dues[data.userId] = data;
    });

    const students = usersSnap.docs.map(doc => {
      const user = doc.data();
      const due = dues[doc.id];

      return {
        uid: doc.id,
        fullName: user.fullName || 'Unnamed Student',
        studentId: user.studentId || '',
        currentSemesterId: user.currentSemesterId || 'Y1-S1',
        paid: due?.status === 'paid',
        paidAmount: Number(due?.paidAmount || 0)
      };
    }).sort((a, b) => a.fullName.localeCompare(b.fullName));

    return NextResponse.json({
      students,
      monthlyAmount: MONTHLY_AMOUNT
    });

  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : 'Unable to load students';

    return NextResponse.json(
      { error: message },
      { status: message === 'UNAUTHORIZED' ? 401 : 403 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.manage_dues');

    const { targetUid, month, paid } = await req.json();

    if (
      typeof targetUid !== 'string' ||
      !targetUid.trim() ||
      typeof month !== 'string' ||
      !MONTH_RE.test(month) ||
      typeof paid !== 'boolean'
    ) {
      return NextResponse.json(
        { error: 'Invalid payment information' },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const userRef = db.doc(`users/${targetUid}`);
    const dueId = `${targetUid}_${month}`;
    const dueRef = db.doc(`tour_dues/${dueId}`);

    const result = await db.runTransaction(async tx => {
      const userSnap = await tx.get(userRef);

      if (!userSnap.exists) {
        throw new Error('STUDENT_NOT_FOUND');
      }

      const student = userSnap.data()!;

      if (
        student.role !== 'student' ||
        student.status !== 'active'
      ) {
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
      const previous = dueSnap.exists ? dueSnap.data()! : {};

      const status = paid ? 'paid' : 'due';
      const paidAmount = paid ? MONTHLY_AMOUNT : 0;

      tx.set(dueRef, {
        dueId,
        userId: targetUid,
        studentId: student.studentId || '',
        semesterId,
        month,
        expectedAmount: MONTHLY_AMOUNT,
        paidAmount,
        remainingAmount: paid ? 0 : MONTHLY_AMOUNT,
        dueDate: previous.dueDate || `${month}-10`,
        status,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: actor.uid
      }, { merge: true });

      const auditRef = db.collection('audit_logs').doc();

      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: paid
          ? 'TOUR_MONTHLY_MARKED_PAID'
          : 'TOUR_MONTHLY_MARKED_DUE',
        targetCollection: 'tour_dues',
        targetId: dueId,
        before: {
          status: previous.status || 'due',
          paidAmount: Number(previous.paidAmount || 0)
        },
        after: {
          status,
          paidAmount
        },
        createdAt: FieldValue.serverTimestamp()
      });

      return {
        paid,
        paidAmount
      };
    });

    return NextResponse.json({
      ok: true,
      ...result
    });

  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : 'Payment update failed';

    const status =
      message === 'UNAUTHORIZED' ? 401 :
      message.startsWith('FORBIDDEN') ? 403 : 400;

    return NextResponse.json(
      { error: message },
      { status }
    );
  }
}
