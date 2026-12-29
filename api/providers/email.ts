import nodemailer from "nodemailer";
import { Resend } from "resend";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendEmailResult {
  ok: boolean;
  provider: "gmail" | "resend" | "none";
  error?: string;
}

function getGmailConfig(): { user: string; pass: string } | null {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (!user || !pass) return null;
  return { user, pass };
}

function getResendConfig(): { apiKey: string; from: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "onboarding@resend.dev";
  return { apiKey, from };
}

export function isEmailConfigured(): boolean {
  return Boolean(getGmailConfig() || getResendConfig());
}

export function getActiveEmailProviderName(): string {
  if (getGmailConfig()) return "Gmail SMTP (Nodemailer)";
  if (getResendConfig()) return "Resend Email API";
  return "Unconfigured";
}

/**
 * Sends an email via Gmail SMTP when GMAIL_USER + GMAIL_APP_PASSWORD are set
 * (works for all recipient addresses without a custom domain), falling back
 * to Resend when only RESEND_API_KEY is configured.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const gmail = getGmailConfig();
  if (gmail) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmail.user,
          pass: gmail.pass,
        },
      });
      await transporter.sendMail({
        from: `"CartCircle" <${gmail.user}>`,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      return { ok: true, provider: "gmail" };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown Gmail SMTP error";
      return { ok: false, provider: "gmail", error: message };
    }
  }

  const resendCfg = getResendConfig();
  if (resendCfg) {
    try {
      const resend = new Resend(resendCfg.apiKey);
      const res = await resend.emails.send({
        from: resendCfg.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      if (res.error) {
        return { ok: false, provider: "resend", error: res.error.message };
      }
      return { ok: true, provider: "resend" };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown Resend error";
      return { ok: false, provider: "resend", error: message };
    }
  }

  return {
    ok: false,
    provider: "none",
    error:
      "Email service is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD (or RESEND_API_KEY).",
  };
}
