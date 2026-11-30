export interface DemoUser {
  id: string;
  googleId: string;
  name: string;
  email: string;
  image?: string;
  phone?: string;
  role: 'EMPLOYEE' | 'ADMIN';
  department?: string;
  isActive: boolean;
  createdAt: string;
}

export interface DemoWindow {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  recurrenceType: 'MANUAL' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
  createdById: string;
  createdAt: string;
}

export interface DemoClaim {
  id: string;
  employeeId: string;
  windowId: string | null;
  expenseDate: string;
  category: string;
  description: string;
  remarks?: string;
  amount: number;
  receiptUrl?: string;
  receiptKey?: string;
  status: 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'PAID';
  isDraftVault: boolean;
  isFlagged: boolean;
  aiExtracted?: boolean;
  aiConfidence?: Record<string, number> | null;
  fileHash?: string | null;
  adminNotes?: string;
  reviewedById?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemoPayment {
  id: string;
  windowId: string;
  employeeId: string;
  totalAmount: number;
  categoryBreakdown: Record<string, number>;
  paidAt: string;
  paidById: string;
  paymentRef?: string;
  notificationSent: boolean;
  createdAt: string;
}

export interface DemoNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export const isDemoMode = (): boolean =>
  process.env.DEMO_MODE === 'true' || !process.env.DATABASE_URL;

const now = new Date();
const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000).toISOString();

export const demoStore = {
  users: [
    {
      id: 'user-admin-1',
      googleId: 'demo-google-admin',
      name: 'Ananya Verma (Admin)',
      email: 'admin@reimbursepro.demo',
      role: 'ADMIN',
      department: 'Finance',
      phone: '+91 98765 00001',
      isActive: true,
      createdAt: daysAgo(60),
    },
    {
      id: 'user-emp-1',
      googleId: 'demo-google-emp-1',
      name: 'Ravi Sharma',
      email: 'ravi@reimbursepro.demo',
      role: 'EMPLOYEE',
      department: 'Engineering',
      phone: '+91 98765 00002',
      isActive: true,
      createdAt: daysAgo(45),
    },
    {
      id: 'user-emp-2',
      googleId: 'demo-google-emp-2',
      name: 'Priya Nair',
      email: 'priya@reimbursepro.demo',
      role: 'EMPLOYEE',
      department: 'Sales',
      phone: '+91 98765 00003',
      isActive: true,
      createdAt: daysAgo(30),
    },
  ] as DemoUser[],

  windows: [
    {
      id: 'win-1',
      label: 'November Week 4 (Nov 25 – Dec 2)',
      startDate: daysAgo(2),
      endDate: daysAhead(3),
      isActive: true,
      recurrenceType: 'WEEKLY',
      createdById: 'user-admin-1',
      createdAt: daysAgo(2),
    },
    {
      id: 'win-0',
      label: 'November Week 2 (Nov 11 – Nov 15)',
      startDate: daysAgo(18),
      endDate: daysAgo(14),
      isActive: false,
      recurrenceType: 'WEEKLY',
      createdById: 'user-admin-1',
      createdAt: daysAgo(18),
    },
  ] as DemoWindow[],

  claims: [
    {
      id: 'claim-1',
      employeeId: 'user-emp-1',
      windowId: 'win-1',
      expenseDate: daysAgo(2),
      category: 'TRAVEL',
      description: 'Uber to client office (Hitech City)',
      remarks: 'Client sprint review',
      amount: 640,
      status: 'SUBMITTED',
      isDraftVault: false,
      isFlagged: false,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    {
      id: 'claim-2',
      employeeId: 'user-emp-1',
      windowId: 'win-1',
      expenseDate: daysAgo(1),
      category: 'FOOD',
      description: 'Team lunch at Paradise',
      amount: 1450,
      status: 'APPROVED',
      isDraftVault: false,
      isFlagged: false,
      reviewedById: 'user-admin-1',
      reviewedAt: daysAgo(0),
      createdAt: daysAgo(1),
      updatedAt: daysAgo(0),
    },
    {
      id: 'claim-3',
      employeeId: 'user-emp-1',
      windowId: 'win-0',
      expenseDate: daysAgo(16),
      category: 'STATIONERY',
      description: 'Notebooks & markers for workshop',
      amount: 890,
      status: 'PAID',
      isDraftVault: false,
      isFlagged: false,
      reviewedById: 'user-admin-1',
      reviewedAt: daysAgo(14),
      createdAt: daysAgo(16),
      updatedAt: daysAgo(13),
    },
    {
      id: 'claim-4',
      employeeId: 'user-emp-1',
      windowId: null,
      expenseDate: daysAgo(0),
      category: 'ELECTRONICS',
      description: 'USB-C Hub for MacBook',
      remarks: 'Saved in vault',
      amount: 2299,
      status: 'DRAFT',
      isDraftVault: true,
      isFlagged: false,
      createdAt: daysAgo(0),
      updatedAt: daysAgo(0),
    },
    {
      id: 'claim-5',
      employeeId: 'user-emp-2',
      windowId: 'win-1',
      expenseDate: daysAgo(1),
      category: 'ACCOMMODATION',
      description: 'Hotel stay - Bengaluru client visit',
      amount: 4800,
      status: 'SUBMITTED',
      isDraftVault: false,
      isFlagged: true,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 'claim-6',
      employeeId: 'user-emp-2',
      windowId: 'win-1',
      expenseDate: daysAgo(2),
      category: 'TRAVEL',
      description: 'IndiGo flight HYD → BLR',
      amount: 5400,
      status: 'APPROVED',
      isDraftVault: false,
      isFlagged: false,
      reviewedById: 'user-admin-1',
      reviewedAt: daysAgo(1),
      createdAt: daysAgo(2),
      updatedAt: daysAgo(1),
    },
  ] as DemoClaim[],

  payments: [
    {
      id: 'pay-1',
      windowId: 'win-0',
      employeeId: 'user-emp-1',
      totalAmount: 890,
      categoryBreakdown: { STATIONERY: 890 },
      paidAt: daysAgo(13),
      paidById: 'user-admin-1',
      paymentRef: 'NEFT-20261117-001',
      notificationSent: true,
      createdAt: daysAgo(13),
    },
  ] as DemoPayment[],

  notifications: [
    {
      id: 'notif-1',
      userId: 'user-emp-1',
      type: 'WINDOW_OPENING',
      title: '📂 Upload Window is Open!',
      message: 'The expense submission window "November Week 4" is now open.',
      isRead: false,
      createdAt: daysAgo(2),
    },
    {
      id: 'notif-2',
      userId: 'user-emp-1',
      type: 'CLAIM_APPROVED',
      title: 'Claim Approved ✅',
      message: 'Your FOOD claim of ₹1,450 has been approved.',
      isRead: false,
      createdAt: daysAgo(0),
    },
  ] as DemoNotification[],

  spendingLimits: [
    { category: 'TRAVEL', monthlyLimit: 10000 },
    { category: 'FOOD', monthlyLimit: 5000 },
    { category: 'ACCOMMODATION', monthlyLimit: 4000 },
  ],
};
