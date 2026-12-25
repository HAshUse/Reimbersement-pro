'use client';

import { ExternalLink, FileText } from 'lucide-react';

interface ReceiptPreviewProps {
  url: string;
  mimeType?: string;
  fileName?: string;
  className?: string;
}

export function ReceiptPreview({ url, mimeType, fileName, className = 'h-80' }: ReceiptPreviewProps) {
  let safeUrl: string | null = null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') safeUrl = parsed.toString();
  } catch {
    safeUrl = null;
  }
  if (!safeUrl) {
    return <p className="text-xs text-red-600">Invalid receipt URL.</p>;
  }

  const isPdf = mimeType === 'application/pdf' || fileName?.toLowerCase().endsWith('.pdf') || safeUrl.toLowerCase().includes('.pdf');
  const openUrl = (() => {
    const parsed = new URL(safeUrl);
    if (isPdf && parsed.pathname.includes('/api/receipts/file/')) {
      parsed.searchParams.set('download', '1');
    }
    return parsed.toString();
  })();

  if (isPdf) {
    return (
      <div className="space-y-2">
        <iframe
          src={safeUrl}
          title={fileName || 'Receipt PDF preview'}
          className={`w-full rounded-lg border border-gray-200 bg-gray-50 ${className}`}
        />
        <a
          href={openUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14213d] hover:underline"
        >
          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
          Download PDF
          <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className={`w-full rounded-lg border border-border bg-stone-50 overflow-hidden flex items-center justify-center ${className}`}>
        <img src={safeUrl} alt={fileName || 'Receipt preview'} className="max-h-full max-w-full object-contain" />
      </div>
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14213d] hover:underline"
      >
        Open full image
        <ExternalLink className="w-3 h-3" aria-hidden="true" />
      </a>
    </div>
  );
}
