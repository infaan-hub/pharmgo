import { env } from "@/lib/env";

/**
 * Optional SMTP mailer (receipts). When SMTP_HOST is unset, mail is
 * console-logged in development and skipped in production.
 */
export async function sendOrderEmail(
  to: string,
  subject: string,
  text: string,
): Promise<void> {
  if (!env.smtpConfigured) {
    if (!env.isProduction) {
      console.log(`[mail] to=${to} subject="${subject}"\n${text.slice(0, 400)}…`);
    }
    return;
  }
  try {
    const nodemailer = (await import("nodemailer")).default;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: Number(process.env.SMTP_PORT ?? 587) === 465,
      auth: process.env.SMTP_USER
        ? {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASSWORD ?? "",
          }
        : undefined,
    });
    await transporter.sendMail({
      from: process.env.SMTP_FROM || "noreply@pharmgo.local",
      to,
      subject,
      text,
    });
  } catch (error) {
    console.error("[mail] receipt email failed:", error);
  }
}
