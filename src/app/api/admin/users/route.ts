import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { requireActor } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    const canViewTourUsers =
      actor.role === 'super_admin' ||
      (actor.role === 'shareholder' &&
        (actor.permissions.includes('tour_fund.add_contribution') ||
          actor.permissions.includes('tour_fund.view_reports')));

    if (!canViewTourUsers) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const snap = await adminDb.collection('users').orderBy('createdAt', 'desc').limit(200).get();
    let users = snap.docs.map((d) => d.data());

    if (actor.role === 'shareholder') {
      users = users.filter((u) => actor.assignedBatchIds?.includes(u.batchId));
    }

    return NextResponse.json({ users });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load users';
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHORIZED' ? 401 : 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = await requireActor(req);
    if (actor.role !== 'super_admin') {
      return NextResponse.json({ error: 'Only Super Admin can modify accounts.' }, { status: 403 });
    }

    const {
      targetUid,
      status,
      role,
      permissions,
      assignedBatchIds,
      batchId,
      departmentId,
      currentSemesterId,
    } = await req.json();

    if (!targetUid) {
      return NextResponse.json({ error: 'targetUid is required.' }, { status: 400 });
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();
    const userRef = adminDb.doc(`users/${targetUid}`);
    const snap = await userRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    const current = snap.data()!;
    const nextStatus = status ?? current.status;
    const nextRole = role ?? current.role;
    const nextPerms = Array.isArray(permissions) ? permissions : current.permissions ?? [];
    const nextBatches = Array.isArray(assignedBatchIds) ? assignedBatchIds : current.assignedBatchIds ?? [];
    const nextBatchId = batchId ?? current.batchId;
    const nextDeptId = departmentId ?? current.departmentId;
    const nextSemId = currentSemesterId ?? current.currentSemesterId;

    await userRef.update({
      status: nextStatus,
      role: nextRole,
      permissions: nextPerms,
      assignedBatchIds: nextBatches,
      batchId: nextBatchId,
      departmentId: nextDeptId,
      currentSemesterId: nextSemId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await adminAuth.setCustomUserClaims(targetUid, {
      role: nextRole,
      status: nextStatus,
      batchId: nextBatchId,
      departmentId: nextDeptId,
      permissions: nextPerms,
      assignedBatchIds: nextBatches,
    });

    await adminDb.collection('audit_logs').add({
      actorUid: actor.uid,
      actorRole: actor.role,
      action: 'USER_ACCOUNT_UPDATED',
      targetCollection: 'users',
      targetId: targetUid,
      before: { status: current.status, role: current.role, batchId: current.batchId },
      after: { status: nextStatus, role: nextRole, batchId: nextBatchId },
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Update failed';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
