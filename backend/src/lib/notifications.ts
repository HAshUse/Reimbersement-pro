import { Resend } from 'resend';

interface PaymentEmailParams {
  to: string;
  name: string;
  amount: number;
  breakdown: Record<string, number>;
  windowLabel: string;
}

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export async function sendPaymentEmail({ to, name, amount, breakdown, windowLabel }: PaymentEmailParams): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.log('[Email] RESEND_API_KEY not set, skipping email notification');
    return;
  }

  const resend = new Resend(process.env.RESEND_API_KEY);

  const breakdownHtml = Object.entries(breakdown)
    .map(([cat, amt]) => `<li style="margin: 4px 0;"><strong>${escapeHtml(cat)}:</strong> ₹${amt.toLocaleString('en-IN')}</li>`)
    .join('');

  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || 'noreply@reimbursepro.com',
    to,
    subject: `💸 Your Expense Reimbursement of ₹${amount.toLocaleString('en-IN')} has been Credited!`,
    html: `
      <!DOCTYPE html>
      <html>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #1a1a1a;">
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 32px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">ReimbursePro 💼</h1>
          <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0;">Payment Notification</p>
        </div>
        <div style="background: white; padding: 32px; border-radius: 0 0 12px 12px; border: 1px solid #e5e7eb; border-top: none;">
          <h2 style="color: #059669; margin: 0 0 16px;">🎉 Payment Credited!</h2>
          <p>Hi <strong>${escapeHtml(name)}</strong>,</p>
          <p>Your expense reimbursement for <strong>${escapeHtml(windowLabel)}</strong> has been processed.</p>
          
          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 20px; margin: 20px 0; text-align: center;">
            <p style="margin: 0; font-size: 14px; color: #6b7280;">Total Credited</p>
            <p style="margin: 8px 0 0; font-size: 32px; font-weight: 700; color: #059669;">₹${amount.toLocaleString('en-IN')}</p>
          </div>

          <h3 style="margin: 0 0 12px; font-size: 16px;">Breakdown:</h3>
          <ul style="margin: 0; padding-left: 20px; color: #374151;">
            ${breakdownHtml}
          </ul>

          <p style="margin: 20px 0 0; font-size: 14px; color: #6b7280;">
            💡 Payment will reflect in your account within 1-2 business days.
          </p>

          <div style="margin-top: 24px; text-align: center;">
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard" 
               style="background: #667eea; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">
              View Details →
            </a>
          </div>
        </div>
        <p style="text-align: center; font-size: 12px; color: #9ca3af; margin-top: 20px;">
          ReimbursePro | Employee Expense Management
        </p>
      </body>
      </html>
    `,
  });

  if (error) {
    throw new Error(`Email send failed: ${error.message}`);
  }
}
