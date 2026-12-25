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
    subject: `Expense reimbursement of ₹${amount.toLocaleString('en-IN')} credited`,
    html: `
      <!DOCTYPE html>
      <html>
      <body style="font-family: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #faf9f6; color: #1c1917;">
        <div style="background: #14213d; padding: 24px 28px; border-radius: 10px 10px 0 0;">
          <h1 style="color: #ffffff; margin: 0; font-size: 18px; font-weight: 600;">ReimbursePro</h1>
          <p style="color: #cbd5e1; margin: 4px 0 0; font-size: 13px;">Payment Notification</p>
        </div>
        <div style="background: #ffffff; padding: 28px; border-radius: 0 0 10px 10px; border: 1px solid #e5e1d8; border-top: none;">
          <h2 style="color: #1c1917; margin: 0 0 12px; font-size: 20px; font-weight: 600;">Payment credited</h2>
          <p style="font-size: 14px; line-height: 1.5; color: #44403c;">Hi <strong>${escapeHtml(name)}</strong>,</p>
          <p style="font-size: 14px; line-height: 1.5; color: #44403c;">Your expense reimbursement for <strong>${escapeHtml(windowLabel)}</strong> has been processed.</p>

          <div style="background: #fafaf9; border: 1px solid #e5e1d8; border-radius: 8px; padding: 20px; margin: 20px 0; text-align: center;">
            <p style="margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #78716c;">Total Credited</p>
            <p style="margin: 6px 0 0; font-size: 28px; font-weight: 600; color: #14213d; font-variant-numeric: tabular-nums;">₹${amount.toLocaleString('en-IN')}</p>
          </div>

          <h3 style="margin: 0 0 10px; font-size: 14px; font-weight: 600; color: #1c1917;">Breakdown</h3>
          <ul style="margin: 0; padding-left: 18px; color: #44403c; font-size: 14px; line-height: 1.6;">
            ${breakdownHtml}
          </ul>

          <p style="margin: 20px 0 0; font-size: 13px; color: #78716c;">
            Payment will reflect in your account within 1-2 business days.
          </p>

          <div style="margin-top: 24px;">
            <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard"
               style="display: inline-block; background: #14213d; color: #ffffff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 500;">
              View Details
            </a>
          </div>
        </div>
        <p style="text-align: center; font-size: 12px; color: #78716c; margin-top: 16px;">
          ReimbursePro · Company Expense Desk
        </p>
      </body>
      </html>
    `,
  });

  if (error) {
    throw new Error(`Email send failed: ${error.message}`);
  }
}
