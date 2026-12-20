import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req, 'tour_fund.record_expense');
    const { semesterId, amount, date, category, description } = await req.json();

    const parsedAmount = Number(amount);
    if (!semesterId || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || !description?.trim()) {
      return NextResponse.json({ error: 'Year/Semester, positive amount, and description are required.' }, { status: 400 });
    }

    if (actor.role === 'shareholder' && !actor.assignedSemesterIds?.includes(semesterId)) {
      return NextResponse.json({ error: 'Forbidden semester.' }, { status: 403 });
    }

    const adminDb = getAdminDb();

    const res = await adminDb.runTransaction(async (tx) => {
      const summaryRef = adminDb.doc(`tour_fund_summary/${semesterId}`);
      const summarySnap = await tx.get(summaryRef);
      const totalContrib = summarySnap.exists ? summarySnap.data()!.totalContributions : 0;
      const prevExpenses = summarySnap.exists ? summarySnap.data()!.totalExpenses : 0;
      const nextExpenses = prevExpenses + parsedAmount;

      const expRef = adminDb.collection('tour_expenses').doc();
      tx.set(expRef, {
        expenseId: expRef.id,
        semesterId,
        amount: parsedAmount,
        date: date || new Date().toISOString().slice(0, 10),
        category: category?.trim() || 'General',
        description: description.trim(),
        status: 'recorded',
        createdByUid: actor.uid,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        summaryRef,
        {
          semesterId,
          totalContributions: totalContrib,
          totalExpenses: nextExpenses,
          availableBalance: totalContrib - nextExpenses,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const auditRef = adminDb.collection('audit_logs').doc();
      tx.set(auditRef, {
        id: auditRef.id,
        actorUid: actor.uid,
        actorRole: actor.role,
        action: 'TOUR_EXPENSE_RECORDED',
        targetCollection: 'tour_expenses',
        targetId: expRef.id,
        before: { totalExpenses: prevExpenses },
        after: { amount: parsedAmount, totalExpenses: nextExpenses },
        createdAt: FieldValue.serverTimestamp(),
      });

      return { expenseId: expRef.id, availableBalance: totalContrib - nextExpenses };
    });

    return NextResponse.json(res, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Expense error';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
