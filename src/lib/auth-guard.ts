import { NextRequest } from 'next/server';
import { getAdminAuth } from './firebase-admin';
import type { PermissionKey, UserRole } from '@/types/database';

export interface VerifiedActor {
  uid: string;
  role: UserRole;
  status: string;
  permissions: PermissionKey[];
  currentSemesterId?: string;
  assignedSemesterIds?: string[];
}

export async function requireActor(
  req: NextRequest,
  requiredPermission?: PermissionKey
): Promise<VerifiedActor> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    throw new Error('UNAUTHORIZED');
  }
  const token = authHeader.slice(7);
  const decoded = await getAdminAuth().verifyIdToken(token, true);

  if (decoded.status !== 'active') {
    throw new Error('ACCOUNT_NOT_ACTIVE');
  }

  const role = decoded.role as UserRole;
  const permissions = (decoded.permissions as PermissionKey[]) ?? [];

  if (
    requiredPermission &&
    role !== 'super_admin' &&
    !(role === 'shareholder' && permissions.includes(requiredPermission))
  ) {
    throw new Error('FORBIDDEN');
  }

  return {
    uid: decoded.uid,
    role,
    status: decoded.status,
    permissions,
    currentSemesterId: decoded.currentSemesterId,
    assignedSemesterIds: decoded.assignedSemesterIds ?? [],
  };
}
