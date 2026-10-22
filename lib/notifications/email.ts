import "server-only";

/**
 * Sends email through Resend (free plan: 3,000 emails a month).
 * Needs RESEND_API_KEY. EMAIL_FROM defaults to Resend's shared test sender,
 * which can only deliver to the address the Resend account was created with;
 * verify a domain in Resend to email anyone.
 */
export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY);

export async function sendEmail(message: { to: string[]; subject: string; html: string; text: string }): Promise<string | null> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return "Email isn't set up (RESEND_API_KEY is missing).";

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Modulr Stock <onboarding@resend.dev>",
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (response.ok) return null;
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    return body?.message ?? `The email service answered ${response.status}.`;
  } catch {
    return "Couldn't reach the email service.";
  }
}
