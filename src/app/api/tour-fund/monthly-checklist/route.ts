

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
      return NextResponse.json({ error: 'Invalid month' }, { status: 400 });
    }

    const db = getAdminDb();

    const usersSnap = await db.collection('users')
      .where('role', '==', 'student')
      .where('status', '==', 'active')
      .get();

    const students = usersSnap.docs
      .map(doc => ({ uid: doc.id, ...doc.data() }))
      .filter((student: any) =>
        actor.role === 'super_admin' ||
        actor.assignedSemesterIds?.includes(student.currentSemesterId)
      );

    const duesSnap = await db.collection('tour_dues')
      .where('month', '==', month)
      .get();

    const dues: Record<string, any> = {};

    duesSnap.docs.forEach(doc => {
      const data = doc.data();
      dues[data.userId] = data;
    });

    return NextResponse.json({
      students: students.map((student: any) => ({
        uid: student.uid,
        fullName: student.fullName || 'Unnamed student',
        studentId: student.studentId || '',
        currentSemesterId: student.currentSemesterId || 'Y1-S1',
        due: dues[student.uid] || {
          status: 'due',
          paidAmount: 0,
          expectedAmount: MONTHLY_AMOUNT
        }
      }))
    });

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 403 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.manage_dues');

    const { targetUid, month, paid } = await req.json();

    if (
      !targetUid ||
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
    const dueRef = db.doc(`tour_dues/${targetUid}_${month}`);

    const result = await db.runTransaction(async tx => {
      const userSnap = await tx.get(userRef);

      if (!userSnap.exists) throw new Error('STUDENT_NOT_FOUND');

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
        dueId: `${targetUid}_${month}`,
        userId: targetUid,
        studentId: student.studentId || '',
        semesterId,
        month,
        expectedAmount: MONTHLY_AMOUNT,
        paidAmount,
        remainingAmount: MONTHLY_AMOUNT - paidAmount,
        dueDate: previous.dueDate || `${month}-10`,
        status,
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: actor.uid
      }, { merge: true });

      const auditRef = db.collection('audit_logs').doc();

      tx.set(auditRef, {
        actorUid: actor.uid,
        action: paid
          ? 'TOUR_MONTHLY_MARKED_PAID'
          : 'TOUR_MONTHLY_MARKED_DUE',
        targetCollection: 'tour_dues',
        targetId: `${targetUid}_${month}`,
        before: {
          status: previous.status || 'due',
          paidAmount: previous.paidAmount || 0
        },
        after: {
          status,
          paidAmount,
          expectedAmount: MONTHLY_AMOUNT
        },
        createdAt: FieldValue.serverTimestamp()
      });

      return {
        status,
        paidAmount,
        remainingAmount: MONTHLY_AMOUNT - paidAmount
      };
    });

    return NextResponse.json({ ok: true, ...result });

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Update failed';

    return NextResponse.json(
      { error: message },
      { status: message.startsWith('FORBIDDEN') ? 403 : 400 }
    );
  }
}
