'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/shared/AppShell';
import { api, type ReceiptExtraction } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { CATEGORY_CONFIG } from '@/lib/utils';
import { ReceiptPreview } from '@/components/claims/ReceiptPreview';
import { AlertCircle, AlertTriangle, CheckCircle, CheckCircle2, Link2, Loader2, Save, Send, Sparkles, Upload } from 'lucide-react';

const claimSchema = z.object({
  expenseDate: z.string().min(1, 'Date is required'),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']),
  description: z.string().min(1, 'Description is required').max(500),
  remarks: z.string().optional(),
  amount: z.number({ invalid_type_error: 'Amount must be a number' }).positive('Amount must be positive'),
  isDraftVault: z.boolean().default(false),
});

type ClaimForm = z.infer<typeof claimSchema>;

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'application/pdf']);

function FieldLabel({
  label,
  htmlFor,
  required,
  autoFilled,
  needsVerify,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  autoFilled?: boolean;
  needsVerify?: boolean;
}) {
  const textClass = 'block text-sm font-medium text-gray-700';
  return (
    <div className="flex items-center justify-between gap-2 mb-1">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={textClass}>
          {label} {required && '*'}
        </label>
      ) : (
        <span className={textClass}>
          {label} {required && '*'}
        </span>
      )}
      <div className="flex items-center gap-1.5">
        {autoFilled && !needsVerify && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 text-stone-700 border border-stone-200">
            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" /> Auto-filled
          </span>
        )}
        {needsVerify && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800 border border-amber-300">
            Please verify
          </span>
        )}
      </div>
    </div>
  );
}

export default function NewClaimPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string | undefined>(undefined);
  const [isDragging, setIsDragging] = useState(false);

  const [extracting, setExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState<string | null>(null);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [receiptKey, setReceiptKey] = useState<string | undefined>(undefined);
  const [fileHash, setFileHash] = useState<string | null>(null);
  const [receiptHashSig, setReceiptHashSig] = useState<string | undefined>(undefined);
  const [extraction, setExtraction] = useState<ReceiptExtraction | null>(null);
  const [driveUrl, setDriveUrl] = useState('');
  const [success, setSuccess] = useState(false);

  const { data: activeWindow, isLoading: windowLoading } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<ClaimForm>({
    resolver: zodResolver(claimSchema),
    defaultValues: {
      isDraftVault: false,
      expenseDate: new Date().toISOString().split('T')[0],
    },
  });

  const handleFile = async (file: File) => {
    setExtractNotice(null);
    setIsDuplicate(false);
    setExtraction(null);

    if (file.type === 'application/pdf' && file.size > MAX_PDF_BYTES) {
      setExtractNotice('PDF exceeds the 4 MB limit. Please compress it or enter details manually.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setExtractNotice('File exceeds the 10 MB limit. Please choose a smaller file or enter details manually.');
      return;
    }
    if (file.type && !ALLOWED_MIME.has(file.type)) {
      setExtractNotice('Unsupported file type. Only JPG, PNG, and PDF files are accepted.');
      return;
    }

    setSelectedFile(file);
    setPreviewUrl((prev) => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setPreviewMime(file.type);
    setExtracting(true);

    try {
      const res = await api.extractReceipt(file);
      setReceiptUrl(res.receiptUrl);
      setReceiptKey(res.receiptKey);
      setFileHash(res.fileHash);
      setReceiptHashSig(res.receiptHashSig);
      setIsDuplicate(res.isDuplicate);
      setPreviewUrl(res.receiptUrl);
      setPreviewMime(res.mimeType);

      if (res.extraction) {
        const ex = res.extraction;
        setExtraction(ex);
        const mappedCat = ex.category.toUpperCase() as ClaimForm['category'];
        setValue('category', mappedCat, { shouldValidate: true });
        if (ex.amount !== null) setValue('amount', ex.amount, { shouldValidate: true });
        if (ex.date) setValue('expenseDate', ex.date, { shouldValidate: true });
        if (ex.vendor) setValue('description', ex.vendor, { shouldValidate: true });
      } else if (res.extractionError) {
        setExtractNotice(res.extractionError);
      }
    } catch (err) {
      setExtractNotice((err as Error).message || 'Could not read receipt automatically. Please enter details manually.');
    } finally {
      setExtracting(false);
    }
  };

  const handleDriveImport = async () => {
    if (!driveUrl.trim()) return;
    setExtractNotice(null);
    setIsDuplicate(false);
    setExtraction(null);
    setExtracting(true);

    try {
      const res = await api.extractReceiptFromDrive(driveUrl.trim());
      setSelectedFile(null);
      setReceiptUrl(res.receiptUrl);
      setReceiptKey(res.receiptKey);
      setFileHash(res.fileHash);
      setReceiptHashSig(res.receiptHashSig);
      setIsDuplicate(res.isDuplicate);
      setPreviewUrl(res.receiptUrl);
      setPreviewMime(res.mimeType);

      if (res.extraction) {
        const ex = res.extraction;
        setExtraction(ex);
        setValue('category', ex.category.toUpperCase() as ClaimForm['category'], { shouldValidate: true });
        if (ex.amount !== null) setValue('amount', ex.amount, { shouldValidate: true });
        if (ex.date) setValue('expenseDate', ex.date, { shouldValidate: true });
        if (ex.vendor) setValue('description', ex.vendor, { shouldValidate: true });
      } else if (res.extractionError) {
        setExtractNotice(res.extractionError);
      }
    } catch (err) {
      setExtractNotice((err as Error).message || 'Could not import receipt from Google Drive.');
    } finally {
      setExtracting(false);
    }
  };

  const { mutate, isPending, error } = useMutation({
    mutationFn: (data: ClaimForm) =>
      api.createClaim({
        ...data,
        amount: Number(data.amount),
        receiptUrl,
        receiptKey,
        aiExtracted: Boolean(extraction),
        aiConfidence: extraction ? extraction.confidence : null,
        fileHash,
        receiptHashSig,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-claims'] });
      queryClient.invalidateQueries({ queryKey: ['claims-summary'] });
      setSuccess(true);
      setTimeout(() => router.push('/dashboard'), 1800);
    },
  });

  const isDraftMode = watch('isDraftVault');

  const needsVerify = (field: keyof ReceiptExtraction['confidence']) => {
    if (!extraction) return false;
    if (field === 'amount' && extraction.amount === null) return true;
    if (field === 'date' && extraction.date === null) return true;
    if (field === 'vendor' && extraction.vendor === null) return true;
    return extraction.confidence[field] < 0.7;
  };

  const isAutoFilled = (field: keyof ReceiptExtraction['confidence']) => {
    if (!extraction) return false;
    if (field === 'amount') return extraction.amount !== null;
    if (field === 'date') return extraction.date !== null;
    if (field === 'vendor') return extraction.vendor !== null;
    return true;
  };

  if (success) {
    return (
      <AppShell>
        <div className="max-w-lg mx-auto text-center py-16">
          <CheckCircle className="w-16 h-16 text-emerald-600 mx-auto mb-4" aria-hidden="true" />
          <h2 className="text-2xl font-bold text-gray-900">
            {isDraftMode ? 'Saved to Vault!' : 'Claim Submitted!'}
          </h2>
          <p className="text-gray-500 mt-2">Redirecting to dashboard...</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900 tracking-tight">New Expense Claim</h1>
          <p className="text-sm text-stone-500 mt-1">Upload a receipt first — we&apos;ll extract the details for you to verify.</p>
        </div>

        {/* Upload Window Status */}
        {!windowLoading && !activeWindow && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
            <div>
              <p className="font-medium text-amber-800 text-sm">Upload window is closed</p>
              <p className="text-amber-700 text-xs mt-1">You can still save to your Draft Vault — your drafts will auto-transfer when the window opens.</p>
            </div>
          </div>
        )}

        {/* TOP: Smart Receipt Upload Dropzone */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <div
            onDragOver={(e) => { e.preventDefault(); if (!extracting) setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (extracting) return;
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            onClick={() => { if (!extracting) document.getElementById('receipt-upload')?.click(); }}
            aria-busy={extracting}
            className={`relative overflow-hidden border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
              extracting
                ? 'border-[#14213d]/40 bg-stone-50 cursor-wait'
                : isDragging
                ? 'border-[#14213d] bg-stone-100 cursor-pointer'
                : 'border-border hover:border-stone-400 cursor-pointer'
            }`}
          >
            {extracting ? (
              <div role="status" aria-live="polite" className="flex flex-col items-center gap-2.5 py-2">
                <Loader2 className="w-7 h-7 text-[#14213d] animate-spin" aria-hidden="true" />
                <p className="text-sm font-semibold text-stone-900">
                  {selectedFile ? `Uploading ${selectedFile.name}...` : 'Importing receipt from Drive...'}
                </p>
                <p className="text-xs text-stone-500">Reading amount, date, vendor, and category</p>
                <div className="w-48 max-w-full h-1.5 rounded-full bg-stone-200 overflow-hidden mt-1">
                  <div className="h-full w-1/2 rounded-full bg-[#14213d] animate-pulse" />
                </div>
              </div>
            ) : (
              <>
                <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                {selectedFile ? (
                  <p className="text-sm text-emerald-800 font-medium inline-flex items-center justify-center gap-1.5 flex-wrap">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" aria-hidden="true" />
                    <span>{selectedFile.name} — tap or drop another file to replace</span>
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-medium text-gray-700">
                      Drop your receipt here, or click to browse
                    </p>
                    <p className="text-xs text-gray-400 mt-1">JPG/PNG up to 10 MB (auto-compressed), PDF up to 4 MB</p>
                  </>
                )}
              </>
            )}
          </div>
          <input
            id="receipt-upload"
            type="file"
            accept=".jpg,.jpeg,.png,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />

          {/* Or import from Google Drive */}
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="drive-url"
                name="driveUrl"
                type="url"
                aria-label="Google Drive share link"
                value={driveUrl}
                disabled={extracting}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder="Paste Google Drive link..."
                className="w-full border border-input rounded-lg pl-9 pr-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={extracting || !driveUrl.trim()}
              onClick={handleDriveImport}
              className="min-h-[40px] min-w-[152px]"
            >
              {extracting && !selectedFile ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                  Importing...
                </>
              ) : (
                'Import from Drive'
              )}
            </Button>
          </div>

          {/* Duplicate Receipt Warning */}
          {isDuplicate && (
            <div className="mt-3 bg-amber-50 border border-amber-300 rounded-lg p-3 flex items-center gap-2.5 text-amber-800 text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>This receipt looks like it was already added.</span>
            </div>
          )}

          {/* Friendly Extraction Error / Fallback Message */}
          {extractNotice && (
            <div className="mt-3 bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2.5 text-red-700 text-sm">
              <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
              <span>{extractNotice}</span>
            </div>
          )}
        </div>

        {/* Preview + Editable Form */}
        <div className={`grid gap-6 ${previewUrl ? 'lg:grid-cols-5' : ''}`}>
          {previewUrl && (
            <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm p-4 h-fit">
              <p className="text-sm font-semibold text-gray-800 mb-3">Receipt Preview</p>
              <ReceiptPreview url={previewUrl} mimeType={previewMime} fileName={selectedFile?.name} className="h-96" />
            </div>
          )}

          <form
            onSubmit={handleSubmit((d) => mutate(d))}
            className={`${previewUrl ? 'lg:col-span-3' : ''} bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-5`}
          >
            {/* Category */}
            <div>
              <FieldLabel
                label="Category"
                required
                autoFilled={isAutoFilled('category')}
                needsVerify={needsVerify('category')}
              />
              {extracting ? (
                <div className="h-24 rounded-lg bg-gray-100 animate-pulse" />
              ) : (
                <div
                  className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 p-1.5 rounded-xl ${
                    needsVerify('category') ? 'bg-amber-50 ring-1 ring-amber-300' : ''
                  }`}
                >
                  {Object.entries(CATEGORY_CONFIG).map(([value, config]) => (
                    <label
                      key={value}
                      className={`flex flex-col items-center p-3 rounded-lg border-2 cursor-pointer transition-all text-center ${
                        watch('category') === value
                          ? 'border-[#14213d] bg-stone-100'
                          : 'border-border bg-white hover:border-stone-300'
                      }`}
                    >
                      <input type="radio" value={value} {...register('category')} className="sr-only" />
                      <span className="text-xs font-medium text-slate-700">{config.label}</span>
                    </label>
                  ))}
                </div>
              )}
              {errors.category && <p className="text-red-500 text-xs mt-1">{errors.category.message}</p>}
            </div>

            {/* Amount + Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel
                  label="Amount (₹)"
                  htmlFor="claim-amount"
                  required
                  autoFilled={isAutoFilled('amount')}
                  needsVerify={needsVerify('amount')}
                />
                {extracting ? (
                  <div className="h-10 rounded-lg bg-gray-100 animate-pulse" />
                ) : (
                  <input
                    id="claim-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    className={`w-full border rounded-lg px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring ${
                      needsVerify('amount') ? 'border-amber-400 bg-amber-50/60' : 'border-input'
                    }`}
                    placeholder="0.00"
                    {...register('amount', { valueAsNumber: true })}
                  />
                )}
                {errors.amount && <p className="text-red-500 text-xs mt-1">{errors.amount.message}</p>}
              </div>

              <div>
                <FieldLabel
                  label="Date of Expense"
                  htmlFor="claim-date"
                  required
                  autoFilled={isAutoFilled('date')}
                  needsVerify={needsVerify('date')}
                />
                {extracting ? (
                  <div className="h-10 rounded-lg bg-gray-100 animate-pulse" />
                ) : (
                  <input
                    id="claim-date"
                    type="date"
                    className={`w-full border rounded-lg px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring ${
                      needsVerify('date') ? 'border-amber-400 bg-amber-50/60' : 'border-input'
                    }`}
                    {...register('expenseDate')}
                  />
                )}
                {errors.expenseDate && <p className="text-red-500 text-xs mt-1">{errors.expenseDate.message}</p>}
              </div>
            </div>

            {/* Description / Vendor */}
            <div>
              <FieldLabel
                label="Description / Vendor"
                htmlFor="claim-description"
                required
                autoFilled={isAutoFilled('vendor')}
                needsVerify={needsVerify('vendor')}
              />
              {extracting ? (
                <div className="h-10 rounded-lg bg-gray-100 animate-pulse" />
              ) : (
                <input
                  id="claim-description"
                  type="text"
                  className={`w-full border rounded-lg px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring ${
                    needsVerify('vendor') ? 'border-amber-400 bg-amber-50/60' : 'border-input'
                  }`}
                  placeholder="e.g. Uber to client office, Team lunch at Swiggy..."
                  {...register('description')}
                />
              )}
              {errors.description && <p className="text-red-500 text-xs mt-1">{errors.description.message}</p>}
            </div>

            {/* Remarks */}
            <div>
              <label htmlFor="claim-remarks" className="block text-sm font-medium text-gray-700 mb-1">
                Notes <span className="text-gray-400">(optional)</span>
              </label>
              <textarea
                id="claim-remarks"
                rows={2}
                className="w-full border border-input rounded-lg px-3 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                placeholder="Any additional notes..."
                {...register('remarks')}
              />
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-sm">
                {(error as Error).message}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
              <Button
                type="submit"
                variant="outline"
                className="flex-1 min-h-[44px]"
                onClick={() => setValue('isDraftVault', true)}
                disabled={isPending || extracting}
              >
                <Save className="w-4 h-4 mr-1.5" aria-hidden="true" />
                Save to Vault
              </Button>
              <Button
                type="submit"
                className="flex-1 min-h-[44px] gradient-brand text-white"
                onClick={() => setValue('isDraftVault', false)}
                disabled={isPending || extracting || !activeWindow}
              >
                <Send className="w-4 h-4 mr-1.5" aria-hidden="true" />
                {isPending ? 'Submitting...' : 'Submit Claim'}
              </Button>
            </div>
            {!activeWindow && (
              <p className="text-xs text-center text-gray-400">Submit is disabled — window is currently closed. Use Vault.</p>
            )}
          </form>
        </div>
      </div>
    </AppShell>
  );
}
