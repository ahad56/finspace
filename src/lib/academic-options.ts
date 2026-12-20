export const DEPARTMENT_OPTIONS = [
  { id: 'FIN', label: 'Finance & Banking' },
  { id: 'ACC', label: 'Accounting & Information Systems' },
  { id: 'MGT', label: 'Management' },
  { id: 'MKT', label: 'Marketing' },
];

export const YEAR_SEMESTER_OPTIONS = [
  { id: 'Y1-S1', label: '1st Year 1st Semester (ফার্স্ট ইয়ার ফার্স্ট সেমিস্টার)' },
  { id: 'Y1-S2', label: '1st Year 2nd Semester (ফার্স্ট ইয়ার সেকেন্ড সেমিস্টার)' },
  { id: 'Y2-S1', label: '2nd Year 1st Semester (সেকেন্ড ইয়ার ফার্স্ট সেমিস্টার)' },
  { id: 'Y2-S2', label: '2nd Year 2nd Semester (সেকেন্ড ইয়ার সেকেন্ড সেমিস্টার)' },
  { id: 'Y3-S1', label: '3rd Year 1st Semester (থার্ড ইয়ার ফার্স্ট সেমিস্টার)' },
  { id: 'Y3-S2', label: '3rd Year 2nd Semester (থার্ড ইয়ার সেকেন্ড সেমিস্টার)' },
  { id: 'Y4-S1', label: '4th Year 1st Semester (ফোর্থ ইয়ার ফার্স্ট সেমিস্টার)' },
  { id: 'Y4-S2', label: '4th Year 2nd Semester (ফোর্থ ইয়ার সেকেন্ড সেমিস্টার)' },
  { id: 'MBA-S1', label: 'MBA 1st Semester (এমবিএ ফার্স্ট সেমিস্টার)' },
  { id: 'MBA-S2', label: 'MBA 2nd Semester (এমবিএ সেকেন্ড সেমিস্টার)' },
];

export function getSemesterLabel(id?: string): string {
  if (!id) return '—';
  return YEAR_SEMESTER_OPTIONS.find((o) => o.id === id)?.label ?? id;
}
