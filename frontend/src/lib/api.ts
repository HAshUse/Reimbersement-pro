// API client for communicating with the Express backend
import { compressReceiptImage } from './image-compress';

// All browser requests go through the same-origin /api/backend proxy, which attaches the JWT server-side
const API_BASE = '/api/backend';

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    const apiPath = endpoint.startsWith('/api/') ? endpoint.slice(4) : endpoint;
    const response = await fetch(`${this.baseUrl}${apiPath}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Network error' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
  }

  // Auth
  async getMe() {
    return this.request<User>('/api/auth/me');
  }

  // Claims
  async getClaims(params?: Record<string, string>) {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<Claim[]>(`/api/claims${qs}`);
  }

  async getClaimsPaginated(params: Record<string, string>) {
    const qs = '?' + new URLSearchParams(params).toString();
    return this.request<PaginatedClaimsResponse>(`/api/claims${qs}`);
  }

  async getClaimsSummary() {
    return this.request<ClaimSummary>('/api/claims/summary');
  }

  async createClaim(data: CreateClaimInput) {
    return this.request<Claim>('/api/claims', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async createBatchClaims(data: { mode: 'SUBMIT' | 'DRAFT'; claims: CreateClaimInput[] }) {
    return this.request<{ count: number; claims: Claim[] }>('/api/claims/batch', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async extractReceipt(file: File): Promise<ExtractReceiptResponse> {
    const compressed = await compressReceiptImage(file);
    // Match Vercel's 4.5 MB serverless request body cap with a clear message instead of a raw 413
    if (compressed.size > 4 * 1024 * 1024) {
      throw new Error('File is larger than 4 MB after compression. Please upload a smaller PDF or image.');
    }
    const formData = new FormData();
    formData.append('file', compressed);

    const response = await fetch(`${this.baseUrl}/receipts/extract`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Extraction failed' }));
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
  }

  async extractReceiptFromDrive(url: string): Promise<ExtractReceiptResponse> {
    return this.request<ExtractReceiptResponse>('/api/receipts/extract-drive', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  }

  async updateClaimStatus(id: string, status: string, adminNotes?: string) {
    return this.request<Claim>(`/api/claims/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNotes }),
    });
  }

  async bulkApproveClaims(claimIds: string[]) {
    return this.request<{ message: string; approved?: number; skippedFlagged?: number }>('/api/claims/bulk-approve', {
      method: 'POST',
      body: JSON.stringify({ claimIds }),
    });
  }

  async transferDrafts() {
    return this.request('/api/claims/transfer-drafts', { method: 'POST' });
  }

  async updateDraft(id: string, data: Partial<CreateClaimInput>) {
    return this.request<Claim>(`/api/claims/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteDraft(id: string) {
    return this.request<{ deleted: boolean }>(`/api/claims/${id}`, { method: 'DELETE' });
  }

  // Spending Limits (admin)
  async getSpendingLimits() {
    return this.request<Array<{ category: string; monthlyLimit: number }>>('/api/limits');
  }

  async updateSpendingLimit(category: string, monthlyLimit: number) {
    return this.request<{ category: string; monthlyLimit: number }>('/api/limits', {
      method: 'PUT',
      body: JSON.stringify({ category, monthlyLimit }),
    });
  }

  // Windows
  async getActiveWindow() {
    return this.request<UploadWindow | null>('/api/windows/active');
  }

  async getWindows() {
    return this.request<UploadWindow[]>('/api/windows');
  }

  async createWindow(data: { label: string; startDate: string; endDate: string; recurrenceType?: string }) {
    return this.request<UploadWindow>('/api/windows', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async closeWindow(id: string) {
    return this.request<UploadWindow>(`/api/windows/${id}/close`, { method: 'PATCH' });
  }

  // Payments
  async getPayments() {
    return this.request<Payment[]>('/api/payments');
  }

  async getPaymentSummary() {
    return this.request<PaymentSummary>('/api/payments/summary');
  }

  async processPayments(data: { employeeIds: string[]; windowId: string; paymentRef?: string }) {
    return this.request('/api/payments/process', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Notifications
  async getNotifications() {
    return this.request<{ notifications: Notification[]; unreadCount: number }>('/api/notifications');
  }

  async markNotificationsRead(ids?: string[]) {
    return this.request('/api/notifications/mark-read', {
      method: 'PATCH',
      body: JSON.stringify({ ids }),
    });
  }

  // Analytics
  async getAnalyticsOverview() {
    return this.request<AnalyticsOverview>('/api/analytics/overview');
  }

  async getAnalyticsByCategory() {
    return this.request<CategoryAnalytics[]>('/api/analytics/by-category');
  }

  async getMonthlyTrend() {
    return this.request<MonthlyTrend[]>('/api/analytics/monthly-trend');
  }

  async getTopSpenders() {
    return this.request<TopSpender[]>('/api/analytics/top-spenders');
  }

  // Users (admin)
  async getUsers() {
    return this.request<User[]>('/api/users');
  }

  async updateUser(id: string, data: Partial<User>) {
    return this.request<User>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }
}

export const api = new ApiClient(API_BASE);

// Types
export interface User {
  id: string;
  email: string;
  name: string;
  image?: string;
  role: 'EMPLOYEE' | 'ADMIN';
  department?: string;
  phone?: string;
  isActive?: boolean;
  createdAt?: string;
}

export interface Claim {
  id: string;
  employeeId: string;
  windowId?: string;
  expenseDate: string;
  category: string;
  description: string;
  remarks?: string;
  amount: number;
  receiptUrl?: string;
  status: string;
  isDraftVault: boolean;
  isFlagged: boolean;
  adminNotes?: string;
  createdAt: string;
  employee?: { id: string; name: string; email: string; department?: string };
  window?: { id: string; label: string; startDate: string; endDate: string };
}

export interface CreateClaimInput {
  expenseDate: string;
  category: string;
  description: string;
  remarks?: string;
  amount: number;
  receiptUrl?: string;
  receiptKey?: string;
  isDraftVault?: boolean;
  windowId?: string;
  aiExtracted?: boolean;
  aiConfidence?: Record<string, number> | null;
  fileHash?: string | null;
  receiptHashSig?: string;
}

export interface ReceiptExtraction {
  amount: number | null;
  currency: string;
  date: string | null;
  vendor: string | null;
  category: 'Travel' | 'Food' | 'Stationery' | 'Electronics' | 'Accommodation' | 'Medical' | 'Other';
  confidence: {
    amount: number;
    date: number;
    vendor: number;
    category: number;
  };
}

export interface ExtractReceiptResponse {
  extraction: ReceiptExtraction | null;
  extractionError?: string;
  fileHash: string;
  receiptHashSig: string;
  isDuplicate: boolean;
  receiptKey: string;
  receiptUrl: string;
  mimeType: string;
}

export interface ClaimSummary {
  submitted: number;
  approved: number;
  pending: number;
  paid: number;
}

export interface PaginatedClaimsResponse {
  data: Claim[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  departments: string[];
}

export interface UploadWindow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  recurrenceType: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  windowId: string;
  employeeId: string;
  totalAmount: number;
  categoryBreakdown: Record<string, number>;
  paidAt?: string;
  paymentRef?: string;
  notificationSent: boolean;
  employee?: User;
  window?: UploadWindow;
}

export interface PaymentSummary {
  window: UploadWindow | null;
  summary: Array<{
    employee: User;
    totalAmount: number;
    breakdown: Record<string, number>;
    claimCount: number;
  }>;
  grandTotal: number;
}

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsOverview {
  totalClaims: number;
  pendingClaims: number;
  approvedClaims: number;
  totalUsers: number;
  totalPayout: number;
}

export interface CategoryAnalytics {
  category: string;
  total: number;
  count: number;
}

export interface MonthlyTrend {
  month: string;
  total: number;
}

export interface TopSpender {
  user: User;
  total: number;
}
