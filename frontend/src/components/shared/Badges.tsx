import {
  Plane,
  Utensils,
  Paperclip,
  Laptop,
  Building2,
  HeartPulse,
  Package,
  FileEdit,
  Send,
  Search,
  CheckCircle2,
  XCircle,
  Banknote,
} from 'lucide-react';
import { CATEGORY_CONFIG, STATUS_CONFIG } from '@/lib/utils';

const CAT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  TRAVEL: Plane,
  FOOD: Utensils,
  STATIONERY: Paperclip,
  ELECTRONICS: Laptop,
  ACCOMMODATION: Building2,
  MEDICAL: HeartPulse,
  OTHER: Package,
};

const STATUS_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  DRAFT: FileEdit,
  SUBMITTED: Send,
  UNDER_REVIEW: Search,
  APPROVED: CheckCircle2,
  REJECTED: XCircle,
  PAID: Banknote,
};

export function CategoryBadge({ category }: { category: string }) {
  const cfg = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.OTHER;
  const Icon = CAT_ICONS[category] || Package;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      {cfg.label}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.DRAFT;
  const Icon = STATUS_ICONS[status] || FileEdit;
  return (
    <span className={`status-pill ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      {cfg.label}
    </span>
  );
}
