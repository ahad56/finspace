export type UserRole = 'student' | 'shareholder' | 'super_admin';
export type AccountStatus = 'pending' | 'active' | 'suspended' | 'rejected';

export type PermissionKey =
  | 'materials.upload'
  | 'materials.edit_own'
  | 'materials.edit_all'
  | 'courses.manage_assigned'
  | 'notices.publish'
  | 'routines.edit'
  | 'tour_fund.add_contribution'
  | 'tour_fund.manage_dues'
  | 'tour_fund.record_expense'
  | 'tour_fund.view_reports';

export interface UserProfile {
  uid: string;
  studentId: string;
  fullName: string;
  email: string;
  mobile: string;
  photoURL?: string;
  role: UserRole;
  permissions: PermissionKey[];
  assignedSemesterIds?: string[];
  universityId: string;
  departmentId: string;
  academicYear: string;
  currentSemesterId: string;
  status: AccountStatus;
  language: 'en' | 'bn';
  funOptOut?: boolean;
}

export type DueStatus = 'paid' | 'partial' | 'due' | 'waived';

export interface TourDueItem {
  dueId: string;
  userId: string;
  studentId: string;
  semesterId: string;
  month: string;
  expectedAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string;
  status: DueStatus;
  lastPaymentDate?: string;
}

export interface TourTransactionItem {
  transactionId: string;
  userId: string;
  studentId: string;
  semesterId: string;
  amount: number;
  type: 'contribution' | 'reversal' | 'adjustment';
  month: string;
  paymentDate: string;
  reference: string;
  note?: string;
  status: 'completed' | 'reversed';
  createdByName: string;
}
