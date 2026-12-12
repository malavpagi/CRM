export const STATUSES = ['New', 'Contacted', 'Won', 'Lost'];

export function getTodayLocalDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isLeadOverdue(lead) {
  if (!lead.follow_up_date) return false;
  if (lead.status !== 'New' && lead.status !== 'Contacted') return false;
  return lead.follow_up_date < getTodayLocalDate();
}