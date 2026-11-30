'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/shared/AppShell';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { CATEGORY_CONFIG, formatDate } from '@/lib/utils';
import { AlertCircle, Upload, CheckCircle } from 'lucide-react';

const claimSchema = z.object({
  expenseDate: z.string().min(1, 'Date is required'),
  category: z.enum(['TRAVEL', 'FOOD', 'STATIONERY', 'ELECTRONICS', 'ACCOMMODATION', 'MEDICAL', 'OTHER']),
  description: z.string().min(1, 'Description is required').max(500),
  remarks: z.string().optional(),
  amount: z.number({ invalid_type_error: 'Amount must be a number' }).positive('Amount must be positive'),
  isDraftVault: z.boolean().default(false),
});

type ClaimForm = z.infer<typeof claimSchema>;

export default function NewClaimPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [success, setSuccess] = useState(false);

  const { data: activeWindow } = useQuery({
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

  const { mutate, isPending, error } = useMutation({
    mutationFn: (data: ClaimForm) => api.createClaim({
      ...data,
      amount: Number(data.amount),
      receiptUrl: uploadedFile ? URL.createObjectURL(uploadedFile) : undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-claims'] });
      queryClient.invalidateQueries({ queryKey: ['claims-summary'] });
      setSuccess(true);
      setTimeout(() => router.push('/dashboard'), 2000);
    },
  });

  const isDraftMode = watch('isDraftVault');

  if (success) {
    return (
      <AppShell>
        <div className="max-w-lg mx-auto text-center py-16">
          <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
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
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">New Expense Claim</h1>
          <p className="text-gray-500 mt-1">Fill in your expense details and attach a receipt.</p>
        </div>

        {/* Window Status */}
        {!activeWindow && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
            <div>
              <p className="font-medium text-amber-800 text-sm">Upload window is closed</p>
              <p className="text-amber-700 text-xs mt-1">You can still save to your Draft Vault — your drafts will auto-transfer when the window opens.</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit((d) => mutate(d))} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-5">
          {/* Category */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Category *</label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {Object.entries(CATEGORY_CONFIG).map(([value, config]) => (
                <label key={value}
                  className={`flex flex-col items-center p-3 rounded-lg border-2 cursor-pointer transition-all text-center ${
                    watch('category') === value
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                  <input type="radio" value={value} {...register('category')} className="sr-only" />
                  <span className="text-xl mb-1">{config.icon}</span>
                  <span className="text-xs font-medium text-gray-700">{config.label}</span>
                </label>
              ))}
            </div>
            {errors.category && <p className="text-red-500 text-xs mt-1">{errors.category.message}</p>}
          </div>

          {/* Amount + Date */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                placeholder="0.00"
                {...register('amount', { valueAsNumber: true })}
              />
              {errors.amount && <p className="text-red-500 text-xs mt-1">{errors.amount.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date of Expense *</label>
              <input
                type="date"
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                {...register('expenseDate')}
              />
              {errors.expenseDate && <p className="text-red-500 text-xs mt-1">{errors.expenseDate.message}</p>}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description / Vendor *</label>
            <input
              type="text"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="e.g. Uber to client office, Team lunch at Swiggy..."
              {...register('description')}
            />
            {errors.description && <p className="text-red-500 text-xs mt-1">{errors.description.message}</p>}
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes <span className="text-gray-400">(optional)</span></label>
            <textarea
              rows={2}
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
              placeholder="Any additional notes..."
              {...register('remarks')}
            />
          </div>

          {/* File Upload */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Receipt / Invoice</label>
            <div
              className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-brand-400 transition-colors cursor-pointer"
              onClick={() => document.getElementById('receipt-upload')?.click()}
            >
              <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2" />
              {uploadedFile ? (
                <p className="text-sm text-green-600 font-medium">✅ {uploadedFile.name}</p>
              ) : (
                <>
                  <p className="text-sm text-gray-600">Click to upload receipt</p>
                  <p className="text-xs text-gray-400 mt-1">JPG, PNG, PDF up to 10MB</p>
                </>
              )}
            </div>
            <input
              id="receipt-upload"
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              className="hidden"
              onChange={(e) => setUploadedFile(e.target.files?.[0] || null)}
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-sm">
              {(error as Error).message}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-3 pt-2">
            <Button
              type="submit"
              variant="outline"
              className="flex-1 border-gray-300"
              onClick={() => setValue('isDraftVault', true)}
              disabled={isPending}
            >
              💾 Save to Vault
            </Button>
            <Button
              type="submit"
              className="flex-1 gradient-brand text-white"
              onClick={() => setValue('isDraftVault', false)}
              disabled={isPending || !activeWindow}
            >
              {isPending ? 'Submitting...' : '📤 Submit Claim'}
            </Button>
          </div>
          {!activeWindow && (
            <p className="text-xs text-center text-gray-400">Submit is disabled — window is currently closed. Use Vault.</p>
          )}
        </form>
      </div>
    </AppShell>
  );
}
