import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const body = await req.json();
    const {
      fullName,
      studentId,
      email,
      mobile,
      password,
      departmentId,
      academicYear,
      currentSemesterId,
      universityId,
    } = body;

    if (!fullName || !studentId || !email || !mobile || !password || !departmentId || !currentSemesterId) {
      return NextResponse.json({ error: 'All required fields must be filled.' }, { status: 400 });
    }

    const normalizedStudentId = String(studentId).trim().toUpperCase();
    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedDept = String(departmentId).trim().toUpperCase();
    const normalizedSem = String(currentSemesterId).trim().toUpperCase();

    const userRecord = await adminAuth.createUser({
      email: normalizedEmail,
      password,
      displayName: fullName.trim(),
    });

    try {
      await adminDb.runTransaction(async (tx) => {
        const indexRef = adminDb.doc(`student_id_index/${normalizedStudentId}`);
        if ((await tx.get(indexRef)).exists) {
          throw new Error('DUPLICATE_STUDENT_ID');
        }

        tx.set(indexRef, { uid: userRecord.uid, createdAt: FieldValue.serverTimestamp() });
        tx.set(adminDb.doc(`users/${userRecord.uid}`), {
          uid: userRecord.uid,
          studentId: normalizedStudentId,
          fullName: fullName.trim(),
          email: normalizedEmail,
          mobile: mobile.trim(),
          role: 'student',
          permissions: [],
          universityId: universityId ?? 'default',
          departmentId: normalizedDept,
          academicYear: String(academicYear || new Date().getFullYear()).trim(),
          currentSemesterId: normalizedSem,
          status: 'pending',
          language: 'en',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      await adminAuth.setCustomUserClaims(userRecord.uid, {
        role: 'student',
        status: 'pending',
        currentSemesterId: normalizedSem,
        departmentId: normalizedDept,
        permissions: [],
      });

      return NextResponse.json(
        { message: 'Registration submitted for FinSpace Admin approval.' },
        { status: 201 }
      );
    } catch (err: unknown) {
      await adminAuth.deleteUser(userRecord.uid);
      if (err instanceof Error && err.message === 'DUPLICATE_STUDENT_ID') {
        return NextResponse.json({ error: 'This Student ID is already registered.' }, { status: 409 });
      }
      throw err;
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Registration failed.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
