import { AppShell } from '@/components/shared/AppShell';

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
