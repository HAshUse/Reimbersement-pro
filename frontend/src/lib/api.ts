// API client for communicating with the Express backend
import { compressReceiptImage } from './image-compress';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

class ApiClient {
  private baseUrl: string;
  private token: string | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  setToken(token: string | null) {
    this.token = token;
    if (typeof window !== 'undefined') {
      if (token) {
        localStorage.setItem('access_token', token);
      } else {
        localStorage.removeItem('access_token');
      }
    }
  }

  getToken(): string | null {
    if (this.token) return this.token;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('access_token');
    }
    return null;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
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
  async demoLogin(role: 'EMPLOYEE' | 'ADMIN') {
    return this.request<{ user: User; accessToken: string; refreshToken: string }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  }

  async getMe() {
    return this.request<User>('/api/auth/me');
  }

  // Claims
  async getClaims(params?: Record<string, string>) {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.request<Claim[]>(`/api/claims${qs}`);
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
    const token = this.getToken();
    const formData = new FormData();
    formData.append('file', compressed);

    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await fetch(`${this.baseUrl}/api/receipts/extract`, {
      method: 'POST',
      headers,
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

  // Health check
  async health() {
    return this.request<{ status: string }>('/health');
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
  mocked?: boolean;
}

export interface ExtractReceiptResponse {
  extraction: ReceiptExtraction | null;
  extractionError?: string;
  fileHash: string;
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
