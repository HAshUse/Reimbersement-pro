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
  }).format(num);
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

export const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  DRAFT:        { label: 'Draft',       color: 'status-draft',        icon: '📝' },
  SUBMITTED:    { label: 'Submitted',   color: 'status-submitted',    icon: '📤' },
  UNDER_REVIEW: { label: 'Under Review',color: 'status-under_review', icon: '🔍' },
  APPROVED:     { label: 'Approved',    color: 'status-approved',     icon: '✅' },
  REJECTED:     { label: 'Rejected',    color: 'status-rejected',     icon: '❌' },
  PAID:         { label: 'Paid',        color: 'status-paid',         icon: '💸' },
};

export const CATEGORY_CONFIG: Record<string, { label: string; icon: string; color: string }> = {
  TRAVEL:        { label: 'Travel',       icon: '✈️',  color: 'text-blue-600 bg-blue-50' },
  FOOD:          { label: 'Food',         icon: '🍽️',  color: 'text-orange-600 bg-orange-50' },
  STATIONERY:    { label: 'Stationery',   icon: '📎',  color: 'text-gray-600 bg-gray-50' },
  ELECTRONICS:   { label: 'Electronics',  icon: '💻',  color: 'text-purple-600 bg-purple-50' },
  ACCOMMODATION: { label: 'Accommodation',icon: '🏨',  color: 'text-teal-600 bg-teal-50' },
  MEDICAL:       { label: 'Medical',      icon: '🏥',  color: 'text-red-600 bg-red-50' },
  OTHER:         { label: 'Other',        icon: '📦',  color: 'text-gray-600 bg-gray-50' },
};
