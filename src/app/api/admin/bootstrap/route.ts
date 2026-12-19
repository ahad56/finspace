import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const { setupSecret, fullName, studentId, email, mobile, password } = await req.json();

    if (!process.env.CRON_SECRET || setupSecret !== process.env.CRON_SECRET) {
      return NextResponse.json({ error: 'Invalid Setup Secret (use your Vercel CRON_SECRET).' }, { status: 401 });
    }

    if (!fullName || !studentId || !email || !password) {
      return NextResponse.json({ error: 'All fields are required.' }, { status: 400 });
    }

    const existingAdmin = await adminDb
      .collection('users')
      .where('role', '==', 'super_admin')
      .limit(1)
      .get();

    if (!existingAdmin.empty) {
      return NextResponse.json(
        { error: 'Super Admin already exists. Bootstrap is permanently locked.' },
        { status: 403 }
      );
    }

    const normalizedId = String(studentId).trim().toUpperCase();
    const normalizedEmail = String(email).trim().toLowerCase();

    const userRecord = await adminAuth.createUser({
      email: normalizedEmail,
      password,
      displayName: fullName.trim(),
    });

    await adminDb.doc(`users/${userRecord.uid}`).set({
      uid: userRecord.uid,
      studentId: normalizedId,
      fullName: fullName.trim(),
      email: normalizedEmail,
      mobile: mobile?.trim() ?? '',
      role: 'super_admin',
      permissions: [],
      universityId: 'default',
      departmentId: 'ADMIN',
      batchId: 'ADMIN',
      academicYear: '2026',
      currentSemesterId: 'ADMIN',
      status: 'active',
      language: 'en',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await adminAuth.setCustomUserClaims(userRecord.uid, {
      role: 'super_admin',
      status: 'active',
      batchId: 'ADMIN',
      departmentId: 'ADMIN',
      permissions: [],
    });

    return NextResponse.json({ message: 'FinSpace Super Admin created successfully!' }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Bootstrap failed.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
