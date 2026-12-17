import { PageNotFound } from '@/components/shared/PageNotFound';

// Catch-all wildcard route (*) for unmatched paths in Next.js App Router
export default function CatchAllNotFoundPage() {
  return <PageNotFound />;
}
