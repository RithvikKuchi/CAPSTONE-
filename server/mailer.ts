import nodemailer from 'nodemailer';

export interface DeliveryResult {
  emailSent: boolean;
  smsSent: boolean;
  mode: 'smtp' | 'dev_unconfigured';
  emailStatusMessage: string;
  smsStatusMessage: string;
}

function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_HOST.trim().length > 0 &&
      process.env.SMTP_USER &&
      process.env.SMTP_USER.trim().length > 0 &&
      process.env.SMTP_PASS &&
      process.env.SMTP_PASS.trim().length > 0
  );
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  code: string;
  resetUrl: string;
  expiresMinutes: number;
}): Promise<{ sent: boolean; mode: 'smtp' | 'dev_unconfigured'; message: string }> {
  if (!isSmtpConfigured()) {
    console.info(
      `[DEV PASSWORD RESET] SMTP not configured. Target=${params.to}, Code=${params.code}, ExpiresIn=${params.expiresMinutes}m`
    );
    return {
      sent: false,
      mode: 'dev_unconfigured',
      message:
        'SMTP email delivery is not configured in this environment. Set SMTP_HOST, SMTP_USER, and SMTP_PASS to send live emails.',
    };
  }

  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
    });

    const from = (process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@nutricare.ai').trim();
    const subject = 'NutriCareAI Password Reset Verification Code';
    const text = [
      `Hello ${params.fullName || 'there'},`,
      '',
      `We received a request to reset your NutriCareAI password.`,
      `Your 6-digit verification code is: ${params.code}`,
      '',
      `This code expires in ${params.expiresMinutes} minutes and can only be used once.`,
      `Or reset directly at: ${params.resetUrl}`,
      '',
      `If you did not request this, you can safely ignore this email.`,
    ].join('\n');

    await transporter.sendMail({ from, to: params.to, subject, text });
    return {
      sent: true,
      mode: 'smtp',
      message: 'Verification code sent to your registered email address.',
    };
  } catch (err) {
    console.warn('SMTP send failed:', (err as Error).message);
    return {
      sent: false,
      mode: 'dev_unconfigured',
      message: 'Unable to deliver reset email via SMTP right now. Please try again later or verify SMTP settings.',
    };
  }
}

export async function sendMobileSecuritySms(params: {
  phone: string;
  title: string;
  body: string;
}): Promise<{ sent: boolean; message: string }> {
  const cleanedPhone = params.phone.trim();
  if (!cleanedPhone) {
    return { sent: false, message: 'No mobile number saved for SMS alerts.' };
  }
  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim() || '';
  if (!webhookUrl) {
    console.info(`[DEV SMS SECURITY ALERT] To=${cleanedPhone}, Title=${params.title}`);
    return { sent: false, message: 'SMS webhook not configured; recorded as an in-app security notification.' };
  }
  if (!isSafeWebhookUrl(webhookUrl)) {
    return { sent: false, message: 'SMS webhook URL was rejected by outbound safety checks.' };
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (process.env.SMS_WEBHOOK_TOKEN?.trim()) {
      headers.Authorization = `Bearer ${process.env.SMS_WEBHOOK_TOKEN.trim()}`;
    }
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: cleanedPhone, title: params.title, message: params.body }),
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) {
      return { sent: false, message: `SMS delivery returned status ${resp.status}.` };
    }
    return { sent: true, message: 'Mobile security notification sent.' };
  } catch (err) {
    console.warn('SMS webhook error:', (err as Error).message);
    return { sent: false, message: 'Could not reach SMS webhook; in-app security alert recorded.' };
  }
}
