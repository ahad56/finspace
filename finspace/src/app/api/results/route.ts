import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';
import { YEAR_SEMESTER_OPTIONS } from '@/lib/academic-options';

export const dynamic = 'force-dynamic';

const SEM_ORDER = YEAR_SEMESTER_OPTIONS.map((y) => y.id);

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode');
    const semesterId = searchParams.get('semesterId') || 'Y1-S1';
    const filterSem = searchParams.get('filterSem') || 'ALL';

    const adminDb = getAdminDb();

    if (mode === 'admin') {
      if (actor.role !== 'super_admin') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const [usersSnap, resultsSnap] = await Promise.all([
        adminDb.collection('users').where('status', '==', 'active').get(),
        adminDb.collection('student_results').where('semesterId', '==', semesterId).get(),
      ]);

      const students = usersSnap.docs
        .map((d) => d.data())
        .filter((u) => {
          if (u.role === 'super_admin') return false;
          if (filterSem !== 'ALL' && u.currentSemesterId !== filterSem) return false;
          return true;
        })
        .sort((a, b) => String(a.studentId || '').localeCompare(String(b.studentId || '')))
        .map((u) => ({
          uid: String(u.uid),
          studentId: String(u.studentId || ''),
          fullName: String(u.fullName || ''),
          currentSemesterId: String(u.currentSemesterId || ''),
        }));

      const resultsByUid: Record<
        string,
        { gpa: number; credits: number; remarks: string }
      > = {};

      resultsSnap.docs.forEach((d) => {
        const data = d.data();
        resultsByUid[data.uid] = {
          gpa: Number(data.gpa ?? 0),
          credits: Number(data.credits ?? 0),
          remarks: String(data.remarks || ''),
        };
      });

      return NextResponse.json({ semesterId, students, resultsByUid });
    }

    // Student / User view: return only their own official results
    const mySnap = await adminDb
      .collection('student_results')
      .where('uid', '==', actor.uid)
      .get();

    const results = mySnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          semesterId: String(data.semesterId),
          gpa: Number(data.gpa ?? 0),
          credits: Number(data.credits ?? 0),
          remarks: String(data.remarks || ''),
        };
      })
      .sort((a, b) => {
        const ia = SEM_ORDER.indexOf(a.semesterId);
        const ib = SEM_ORDER.indexOf(b.semesterId);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

    let cgpa = 0;
    if (results.length > 0) {
      const totalCreds = results.reduce((sum, r) => sum + (r.credits > 0 ? r.credits : 0), 0);
      if (totalCreds > 0) {
        const weighted = results.reduce(
          (sum, r) => sum + r.gpa * (r.credits > 0 ? r.credits : 0),
          0
        );
        cgpa = weighted / totalCreds;
      } else {
        cgpa = results.reduce((sum, r) => sum + r.gpa, 0) / results.length;
      }
    }

    return NextResponse.json({ results, cgpa: Number(cgpa.toFixed(2)) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load results.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    if (actor.role !== 'super_admin') {
      return NextResponse.json({ error: 'Only Super Admin can publish results.' }, { status: 403 });
    }

    const body = await req.json();
    const { semesterId, entries } = body as {
      semesterId: string;
      entries: { uid: string; gpa: number; credits?: number; remarks?: string }[];
    };

    if (!semesterId || !Array.isArray(entries) || entries.length === 0) {
      return NextResponse.json({ error: 'Semester and at least one result entry required.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const batch = adminDb.batch();
    let savedCount = 0;

    for (const entry of entries) {
      const gpaNum = Number(entry.gpa);
      if (!entry.uid || !Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > 4.0) continue;

      const userSnap = await adminDb.doc(`users/${entry.uid}`).get();
      if (!userSnap.exists) continue;
      const u = userSnap.data()!;

      const docId = `${entry.uid}_${semesterId}`;
      batch.set(
        adminDb.doc(`student_results/${docId}`),
        {
          id: docId,
          uid: entry.uid,
          studentId: u.studentId || '',
          fullName: u.fullName || '',
          semesterId,
          gpa: Number(gpaNum.toFixed(2)),
          credits: Number(entry.credits || 0),
          remarks: (entry.remarks || '').trim(),
          updatedByUid: actor.uid,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const notifRef = adminDb.collection('notifications').doc();
      batch.set(notifRef, {
        id: notifRef.id,
        userId: entry.uid,
        category: 'academic',
        title: `Result Published (${semesterId})`,
        message: `Your official GPA for ${semesterId} is ${gpaNum.toFixed(2)}.`,
        link: '/cgpa',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      savedCount++;
    }

    await batch.commit();
    return NextResponse.json({ ok: true, savedCount });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save results.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
