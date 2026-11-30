'use client';

import { ExternalLink, FileText } from 'lucide-react';

interface ReceiptPreviewProps {
  url: string;
  mimeType?: string;
  fileName?: string;
  className?: string;
}

export function ReceiptPreview({ url, mimeType, fileName, className = 'h-80' }: ReceiptPreviewProps) {
  const isPdf = mimeType === 'application/pdf' || fileName?.toLowerCase().endsWith('.pdf') || url.toLowerCase().includes('.pdf');

  if (isPdf) {
    return (
      <div className="space-y-2">
        <iframe
          src={url}
          title={fileName || 'Receipt PDF preview'}
          className={`w-full rounded-lg border border-gray-200 bg-gray-50 ${className}`}
        />
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline"
        >
          <FileText className="w-3.5 h-3.5" />
          Open PDF in new tab
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className={`w-full rounded-lg border border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center ${className}`}>
        <img src={url} alt={fileName || 'Receipt preview'} className="max-h-full max-w-full object-contain" />
      </div>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline"
      >
        Open full image
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
}
