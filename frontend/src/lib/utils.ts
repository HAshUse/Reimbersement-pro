import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNow, differenceInHours, differenceInMinutes } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | string): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatDate(date: string | Date): string {
  return format(new Date(date), 'dd MMM yyyy');
}

export function formatRelative(date: string | Date): string {
  return formatDistanceToNow(new Date(date), { addSuffix: true });
}

export function getWindowCountdown(endDate: string): string {
  const end = new Date(endDate);
  const now = new Date();
  const hours = differenceInHours(end, now);
  const minutes = differenceInMinutes(end, now) % 60;

  if (hours < 0) return 'Closed';
  if (hours === 0) return `${minutes}m remaining`;
  if (hours < 24) return `${hours}h ${minutes}m remaining`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h remaining`;
}

export const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  DRAFT:        { label: 'Draft',        color: 'status-draft' },
  SUBMITTED:    { label: 'Submitted',    color: 'status-submitted' },
  UNDER_REVIEW: { label: 'Under Review', color: 'status-under_review' },
  APPROVED:     { label: 'Approved',     color: 'status-approved' },
  REJECTED:     { label: 'Rejected',     color: 'status-rejected' },
  PAID:         { label: 'Paid',         color: 'status-paid' },
};

export const CATEGORY_CONFIG: Record<string, { label: string; color: string }> = {
  TRAVEL:        { label: 'Travel',        color: 'text-sky-800 bg-sky-50 border-sky-200/80' },
  FOOD:          { label: 'Food',          color: 'text-amber-800 bg-amber-50 border-amber-200/80' },
  STATIONERY:    { label: 'Stationery',    color: 'text-stone-700 bg-stone-100 border-stone-200' },
  ELECTRONICS:   { label: 'Electronics',   color: 'text-stone-800 bg-stone-100 border-stone-300' },
  ACCOMMODATION: { label: 'Accommodation', color: 'text-teal-800 bg-teal-50 border-teal-200/80' },
  MEDICAL:       { label: 'Medical',       color: 'text-rose-800 bg-rose-50 border-rose-200/80' },
  OTHER:         { label: 'Other',         color: 'text-stone-700 bg-stone-50 border-stone-200' },
};

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    // Neutralize Excel/Sheets formula injection
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
