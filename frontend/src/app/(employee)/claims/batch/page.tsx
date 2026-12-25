'use client';

import { useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/shared/AppShell';
import { api, type CreateClaimInput, type ReceiptExtraction } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { CATEGORY_CONFIG, formatCurrency } from '@/lib/utils';
import { ReceiptPreview } from '@/components/claims/ReceiptPreview';
import {
  AlertTriangle,
  FileText,
  Loader2,
  Lock,
  Radio,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

const MAX_FILES = 20;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const CONCURRENCY = 3;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'application/pdf']);

type RowStatus = 'reading' | 'ready' | 'needs_review' | 'failed';

interface BatchRow {
  id: string;
  file: File;
  localUrl: string;
  receiptUrl?: string;
  receiptKey?: string;
  mimeType?: string;
  fileHash?: string | null;
  receiptHashSig?: string;
  isDuplicate: boolean;
  status: RowStatus;
  errorMessage?: string;
  category: string;
  amount: string;
  expenseDate: string;
  description: string;
  remarks: string;
  aiExtracted: boolean;
  confidence: ReceiptExtraction['confidence'] | null;
}

function getRowErrors(row: BatchRow): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!row.category) errs.category = 'Required';
  const amt = Number(row.amount);
  if (!row.amount || !Number.isFinite(amt) || amt <= 0) errs.amount = 'Enter amount > 0';
  if (!row.expenseDate) errs.expenseDate = 'Required';
  if (!row.description.trim()) errs.description = 'Required';
  return errs;
}

function isLowConf(row: BatchRow, field: keyof ReceiptExtraction['confidence']): boolean {
  if (!row.aiExtracted || !row.confidence) return false;
  return row.confidence[field] < 0.7;
}

export default function BatchUploadPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [rows, setRows] = useState<BatchRow[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [previewRow, setPreviewRow] = useState<BatchRow | null>(null);
  const activeWorkers = useRef(0);
  const queueRef = useRef<string[]>([]);
  const fileMapRef = useRef<Map<string, File>>(new Map());

  const { data: activeWindow } = useQuery({
    queryKey: ['active-window'],
    queryFn: () => api.getActiveWindow(),
  });

  const processOneRow = async (rowId: string, file: File) => {
    try {
      const res = await api.extractReceipt(file);
      setRows((prev) => {
        // Also flag duplicates within the current batch
        const batchDup = prev.some((r) => r.id !== rowId && r.fileHash && r.fileHash === res.fileHash);
        return prev.map((r) => {
          if (r.id !== rowId) return r;
          const ex = res.extraction;
          if (!ex) {
            return {
              ...r,
              receiptUrl: res.receiptUrl,
              receiptKey: res.receiptKey,
              mimeType: res.mimeType,
              fileHash: res.fileHash,
              receiptHashSig: res.receiptHashSig,
              isDuplicate: res.isDuplicate || batchDup,
              status: 'failed',
              errorMessage: res.extractionError || 'Extraction failed',
            };
          }
          const hasLowOrMissing =
            ex.amount === null ||
            ex.date === null ||
            ex.vendor === null ||
            ex.confidence.amount < 0.7 ||
            ex.confidence.date < 0.7 ||
            ex.confidence.vendor < 0.7 ||
            ex.confidence.category < 0.7;

          return {
            ...r,
            receiptUrl: res.receiptUrl,
            receiptKey: res.receiptKey,
            mimeType: res.mimeType,
            fileHash: res.fileHash,
            receiptHashSig: res.receiptHashSig,
            isDuplicate: res.isDuplicate || batchDup,
            status: hasLowOrMissing ? 'needs_review' : 'ready',
            errorMessage: undefined,
            category: ex.category.toUpperCase(),
            amount: ex.amount !== null ? String(ex.amount) : '',
            expenseDate: ex.date || new Date().toISOString().split('T')[0],
            description: ex.vendor || '',
            aiExtracted: true,
            confidence: ex.confidence,
          };
        });
      });
    } catch (err) {
      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? { ...r, status: 'failed', errorMessage: (err as Error).message || 'Failed to read receipt' }
            : r
        )
      );
    }
  };

  const pumpQueue = () => {
    while (activeWorkers.current < CONCURRENCY && queueRef.current.length > 0) {
      const nextId = queueRef.current.shift()!;
      const file = fileMapRef.current.get(nextId);
      if (!file) continue;
      activeWorkers.current++;
      processOneRow(nextId, file).finally(() => {
        activeWorkers.current--;
        fileMapRef.current.delete(nextId);
        pumpQueue();
      });
    }
  };

  const addFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    const availableSlots = MAX_FILES - rows.length;
    if (availableSlots <= 0) {
      const msg = `Maximum ${MAX_FILES} receipts per batch. Submit or remove files before adding more.`;
      setLimitError(msg);
      toast({ title: 'Batch limit reached', description: msg, variant: 'destructive' });
      return;
    }

    const accepted = incoming.slice(0, availableSlots);
    const skipped = incoming.length - accepted.length;
    if (skipped > 0) {
      const msg = `Batch limit is ${MAX_FILES} receipts — added ${accepted.length} and skipped ${skipped}.`;
      setLimitError(msg);
      toast({ title: 'Batch limit reached', description: msg, variant: 'destructive' });
    } else {
      setLimitError(null);
    }
    const newRows: BatchRow[] = [];

    for (const file of accepted) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const invalidSize =
        file.type === 'application/pdf' ? file.size > MAX_PDF_BYTES : file.size > MAX_BYTES;
      const invalidType = Boolean(file.type && !ALLOWED_MIME.has(file.type));

      newRows.push({
        id,
        file,
        localUrl: URL.createObjectURL(file),
        mimeType: file.type,
        isDuplicate: false,
        status: invalidSize || invalidType ? 'failed' : 'reading',
        errorMessage: invalidSize
          ? file.type === 'application/pdf'
            ? 'PDF exceeds 4 MB limit'
            : 'Exceeds 10 MB limit'
          : invalidType
          ? 'Only JPG, PNG, PDF allowed'
          : undefined,
        category: 'OTHER',
        amount: '',
        expenseDate: new Date().toISOString().split('T')[0],
        description: file.name.replace(/\.[^.]+$/, ''),
        remarks: '',
        aiExtracted: false,
        confidence: null,
      });

      if (!invalidSize && !invalidType) {
        fileMapRef.current.set(id, file);
        queueRef.current.push(id);
      }
    }

    setRows((prev) => [...prev, ...newRows]);
    pumpQueue();
  };

  const retryRow = (row: BatchRow) => {
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: 'reading', errorMessage: undefined } : r)));
    fileMapRef.current.set(row.id, row.file);
    queueRef.current.push(row.id);
    pumpQueue();
  };

  const updateRow = (id: string, patch: Partial<BatchRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const deleteRow = (id: string) => {
    fileMapRef.current.delete(id);
    setLimitError(null);
    setRows((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target?.localUrl) URL.revokeObjectURL(target.localUrl);
      return prev.filter((r) => r.id !== id);
    });
  };

  const { mutate: submitBatch, isPending: isSaving } = useMutation({
    mutationFn: () => {
      const mode: 'SUBMIT' | 'DRAFT' = activeWindow ? 'SUBMIT' : 'DRAFT';
      const payload: CreateClaimInput[] = rows.map((r) => ({
        expenseDate: r.expenseDate,
        category: r.category,
        description: r.description.trim(),
        remarks: r.remarks.trim() || undefined,
        amount: Number(r.amount),
        receiptUrl: r.receiptUrl,
        receiptKey: r.receiptKey,
        isDraftVault: mode === 'DRAFT',
        aiExtracted: r.aiExtracted,
        aiConfidence: r.confidence,
        fileHash: r.fileHash ?? null,
        receiptHashSig: r.receiptHashSig,
      }));
      return api.createBatchClaims({ mode, claims: payload });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['my-claims'] });
      queryClient.invalidateQueries({ queryKey: ['vault-drafts'] });
      queryClient.invalidateQueries({ queryKey: ['claims-summary'] });
      const target = activeWindow ? '/dashboard' : '/vault';
      toast({
        title: activeWindow ? 'Batch submitted!' : 'Saved to Draft Vault!',
        description: `${res.count} receipt(s) ${activeWindow ? 'submitted for review' : 'saved to your vault'}.`,
      });
      router.push(target);
    },
    onError: (err) => {
      toast({ title: 'Batch save failed', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const anyReading = rows.some((r) => r.status === 'reading');
  const readingCount = rows.filter((r) => r.status === 'reading').length;
  const doneCount = rows.length - readingCount;
  const progressPct = rows.length > 0 ? Math.round((doneCount / rows.length) * 100) : 0;
  const needsReviewCount = rows.filter((r) => r.status === 'needs_review').length;
  const totalAmount = rows.reduce((sum, r) => {
    const n = Number(r.amount);
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0);
  const hasValidationErrors = rows.some((r) => Object.keys(getRowErrors(r)).length > 0);
  const canSubmit = rows.length > 0 && !anyReading && !hasValidationErrors && !isSaving;

  const statusChip = (row: BatchRow) => {
    switch (row.status) {
      case 'reading':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-sky-50 text-sky-800 border border-sky-200/80">
            <Loader2 className="w-3 h-3 animate-spin" /> Reading
          </span>
        );
      case 'ready':
        return <span className="status-pill status-approved">Ready</span>;
      case 'needs_review':
        return <span className="status-pill status-under_review">Needs review</span>;
      case 'failed':
        return <span className="status-pill status-rejected">Failed</span>;
    }
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Batch Upload</h1>
          <p className="text-gray-500 mt-1">
            Drop up to 20 receipts — we&apos;ll extract details 3 at a time so you can review and submit together.
          </p>
        </div>

        {/* Multi-file Dropzone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
          }}
          onClick={() => document.getElementById('batch-upload')?.click()}
          aria-busy={anyReading}
          className={`bg-white border-2 border-dashed rounded-xl p-6 sm:p-8 text-center cursor-pointer transition-colors ${
            anyReading
              ? 'border-[#14213d]/40 bg-stone-50/70'
              : isDragging
              ? 'border-[#14213d] bg-stone-100'
              : 'border-border hover:border-stone-400'
          }`}
        >
          {anyReading ? (
            <div role="status" aria-live="polite" className="max-w-sm mx-auto space-y-2.5 py-1">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-stone-900">
                <Loader2 className="w-4 h-4 text-[#14213d] animate-spin" aria-hidden="true" />
                <span>Uploading &amp; reading {doneCount} of {rows.length} receipts...</span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#14213d] transition-all duration-300"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>
              <p className="text-xs text-stone-500">
                {readingCount} remaining · Tap or drop to add more ({rows.length}/{MAX_FILES})
              </p>
            </div>
          ) : (
            <>
              <Upload className="w-8 h-8 text-stone-400 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-stone-800">
                Drop up to {MAX_FILES} receipts here, or tap to select files
              </p>
              <p className="text-xs text-stone-500 mt-1">
                JPG/PNG up to 10 MB (auto-compressed), PDF up to 4 MB ({rows.length}/{MAX_FILES} added)
              </p>
            </>
          )}
          <input
            id="batch-upload"
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {limitError && (
          <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex items-center justify-between gap-3 text-sm text-rose-800">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" aria-hidden="true" />
              {limitError}
            </span>
            <button
              type="button"
              aria-label="Dismiss limit error"
              onClick={() => setLimitError(null)}
              className="p-1 rounded hover:bg-rose-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Summary Bar */}
        {rows.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6 text-sm">
              <div>
                <span className="text-gray-500">Receipts: </span>
                <span className="font-bold text-gray-900">{rows.length}</span>
              </div>
              <div>
                <span className="text-gray-500">Total Amount: </span>
                <span className="font-bold text-gray-900">{formatCurrency(totalAmount)}</span>
              </div>
              <div>
                <span className="text-gray-500">Needs Review: </span>
                <span className={`font-bold ${needsReviewCount > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {needsReviewCount}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium">
              {activeWindow ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                  Open ({activeWindow.label})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Closed (saves to Draft Vault)
                </span>
              )}
            </div>
          </div>
        )}

        {/* Desktop Editable Table */}
        {rows.length > 0 && (
          <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500 uppercase">
                  <th className="px-3 py-3 text-left w-14">Receipt</th>
                  <th className="px-3 py-3 text-left min-w-[130px]">Category</th>
                  <th className="px-3 py-3 text-left w-28">Amount (₹)</th>
                  <th className="px-3 py-3 text-left w-36">Date</th>
                  <th className="px-3 py-3 text-left min-w-[170px]">Vendor</th>
                  <th className="px-3 py-3 text-left min-w-[130px]">Notes</th>
                  <th className="px-3 py-3 text-left min-w-[150px]">Status</th>
                  <th className="px-3 py-3 text-right w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const errs = getRowErrors(row);
                  const isPdf = row.mimeType === 'application/pdf' || row.file.name.toLowerCase().endsWith('.pdf');
                  return (
                    <tr key={row.id} className="align-middle hover:bg-slate-50/50">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          title="Preview receipt"
                          aria-label={`Preview ${row.file.name}`}
                          onClick={() => setPreviewRow(row)}
                          className="w-10 h-10 rounded-lg border border-border bg-stone-50 flex items-center justify-center overflow-hidden hover:ring-2 hover:ring-ring"
                        >
                          {isPdf ? (
                            <FileText className="w-4 h-4 text-red-600" />
                          ) : (
                            <img src={row.receiptUrl || row.localUrl} alt="" className="w-full h-full object-cover" />
                          )}
                        </button>
                      </td>

                      <td className="px-3 py-3">
                        <select
                          value={row.category}
                          disabled={row.status === 'reading'}
                          onChange={(e) => updateRow(row.id, { category: e.target.value })}
                          className={`w-full h-9 border rounded-lg px-2.5 text-xs bg-white ${
                            isLowConf(row, 'category') ? 'border-amber-400 bg-amber-50' : 'border-slate-300'
                          }`}
                        >
                          {Object.entries(CATEGORY_CONFIG).map(([v, c]) => (
                            <option key={v} value={v}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={row.status === 'reading'}
                          value={row.amount}
                          onChange={(e) => updateRow(row.id, { amount: e.target.value })}
                          className={`w-full h-9 border rounded-lg px-2.5 text-xs tabular-nums ${
                            errs.amount
                              ? 'border-red-400 bg-red-50'
                              : isLowConf(row, 'amount')
                              ? 'border-amber-400 bg-amber-50'
                              : 'border-slate-300'
                          }`}
                        />
                        {errs.amount && <p className="text-[11px] text-red-600 mt-1 leading-tight">{errs.amount}</p>}
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="date"
                          disabled={row.status === 'reading'}
                          value={row.expenseDate}
                          onChange={(e) => updateRow(row.id, { expenseDate: e.target.value })}
                          className={`w-full h-9 border rounded-lg px-2.5 text-xs tabular-nums ${
                            errs.expenseDate
                              ? 'border-red-400 bg-red-50'
                              : isLowConf(row, 'date')
                              ? 'border-amber-400 bg-amber-50'
                              : 'border-slate-300'
                          }`}
                        />
                        {errs.expenseDate && <p className="text-[11px] text-red-600 mt-1 leading-tight">{errs.expenseDate}</p>}
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="text"
                          disabled={row.status === 'reading'}
                          value={row.description}
                          onChange={(e) => updateRow(row.id, { description: e.target.value })}
                          placeholder="Vendor"
                          className={`w-full h-9 border rounded-lg px-2.5 text-xs ${
                            errs.description
                              ? 'border-red-400 bg-red-50'
                              : isLowConf(row, 'vendor')
                              ? 'border-amber-400 bg-amber-50'
                              : 'border-slate-300'
                          }`}
                        />
                        {errs.description && <p className="text-[11px] text-red-600 mt-1 leading-tight">{errs.description}</p>}
                      </td>

                      <td className="px-3 py-3">
                        <input
                          type="text"
                          disabled={row.status === 'reading'}
                          value={row.remarks}
                          onChange={(e) => updateRow(row.id, { remarks: e.target.value })}
                          placeholder="Optional"
                          className="w-full h-9 border border-slate-300 rounded-lg px-2.5 text-xs"
                        />
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {statusChip(row)}
                          {row.isDuplicate && (
                            <span
                              title="This receipt looks like it was already added"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800"
                            >
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" /> Duplicate
                            </span>
                          )}
                        </div>
                        {row.errorMessage && (
                          <p title={row.errorMessage} className="text-[11px] text-red-600 mt-1 truncate max-w-[170px]">
                            {row.errorMessage}
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {row.status === 'failed' && (
                            <button
                              type="button"
                              title="Retry extraction"
                              aria-label="Retry extraction"
                              onClick={() => retryRow(row)}
                              className="p-2 rounded-lg text-[#14213d] hover:bg-stone-100"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Delete row"
                            aria-label="Delete row"
                            onClick={() => deleteRow(row.id)}
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile Card View (< md) */}
        {rows.length > 0 && (
          <div className="md:hidden space-y-4">
            {rows.map((row) => {
              const errs = getRowErrors(row);
              const isPdf = row.mimeType === 'application/pdf' || row.file.name.toLowerCase().endsWith('.pdf');
              return (
                <div key={row.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewRow(row)}
                      className="flex items-center gap-2 text-left"
                    >
                      <div className="relative w-10 h-10 rounded-lg border border-border bg-stone-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                        {isPdf ? (
                          <FileText className="w-5 h-5 text-rose-600" />
                        ) : (
                          <img src={row.receiptUrl || row.localUrl} alt="" className="w-full h-full object-cover" />
                        )}
                        {row.status === 'reading' && (
                          <div className="absolute inset-0 bg-white/75 flex items-center justify-center">
                            <Loader2 className="w-4 h-4 text-[#14213d] animate-spin" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <span className="text-xs font-medium text-gray-700 truncate max-w-[140px]">{row.file.name}</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      {statusChip(row)}
                      {row.status === 'failed' && (
                        <button type="button" onClick={() => retryRow(row)} className="p-1.5 text-[#14213d] hover:bg-stone-100 rounded-md">
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}
                      <button type="button" onClick={() => deleteRow(row.id)} className="p-1.5 text-red-500">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {row.isDuplicate && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> This receipt looks like it was already added.
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-gray-500">Category</label>
                      <select
                        value={row.category}
                        onChange={(e) => updateRow(row.id, { category: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
                      >
                        {Object.entries(CATEGORY_CONFIG).map(([v, c]) => (
                          <option key={v} value={v}>{c.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-500">Amount (₹)</label>
                      <input
                        type="number"
                        value={row.amount}
                        onChange={(e) => updateRow(row.id, { amount: e.target.value })}
                        className={`w-full border rounded-lg px-2 py-1.5 text-xs ${errs.amount ? 'border-red-400' : 'border-gray-300'}`}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-500">Date</label>
                      <input
                        type="date"
                        value={row.expenseDate}
                        onChange={(e) => updateRow(row.id, { expenseDate: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-500">Vendor</label>
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) => updateRow(row.id, { description: e.target.value })}
                        className={`w-full border rounded-lg px-2 py-1.5 text-xs ${errs.description ? 'border-red-400' : 'border-gray-300'}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Primary Action Bar */}
        {rows.length > 0 && (
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              variant="outline"
              onClick={() => {
                rows.forEach((r) => { if (r.localUrl) URL.revokeObjectURL(r.localUrl); });
                fileMapRef.current.clear();
                queueRef.current = [];
                setLimitError(null);
                setRows([]);
              }}
              disabled={isSaving}
            >
              Clear all
            </Button>
            <Button
              className="gradient-brand text-white min-w-[200px] min-h-[44px]"
              disabled={!canSubmit}
              onClick={() => submitBatch()}
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : anyReading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                  Uploading ({doneCount}/{rows.length})...
                </>
              ) : activeWindow ? (
                `Submit all (${rows.length})`
              ) : (
                `Save all to Draft Vault (${rows.length})`
              )}
            </Button>
          </div>
        )}

        {/* Receipt Preview Modal */}
        {previewRow && (
          <div
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
            onClick={() => setPreviewRow(null)}
          >
            <div
              className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <p className="font-semibold text-gray-900 truncate">{previewRow.file.name}</p>
                <button type="button" onClick={() => setPreviewRow(null)} className="p-1 rounded-lg hover:bg-gray-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ReceiptPreview
                url={previewRow.receiptUrl || previewRow.localUrl}
                mimeType={previewRow.mimeType}
                fileName={previewRow.file.name}
                className="h-[60vh]"
              />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
