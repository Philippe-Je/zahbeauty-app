// lib/email.ts
// ----------------------------------------------------------------------------
// Client-side helper for sending transactional emails via the send-email Edge
// Function (which holds the Resend key server-side). The app never talks to
// Resend directly.
//
// Templates:
//   buildBookingReceived     - at payment: "we got your deposit, pending"
//   buildBookingConfirmation - when the admin confirms: "you're booked in"
//   buildCancellationEmail   - on cancel (client/admin, refunded or not)
//   build24hReminder, buildReviewPrompt - scheduled
//
// Sends are best-effort: a failed email must never block or roll back the
// booking action that triggered it (the "Quietly" wrapper catches + logs).
// ----------------------------------------------------------------------------

import { supabase } from "@/lib/supabase";

const BRAND = {
  charcoal: "#1C1C1C",
  gold: "#C9A96E",
  cream: "#FAF7F2",
  stone: "#8A8A8A",
  border: "#E8E3DC",
  white: "#FFFFFF",
};

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
};

export type BookingEmailData = {
  clientName: string;
  serviceName: string;
  appointmentDate: string; // "YYYY-MM-DD"
  appointmentTime: string; // "HH:MM" or a display string
  totalPrice: number; // dollars
};

// ---------------------------------------------------------------------------
// Low-level send
// ---------------------------------------------------------------------------

export async function sendEmail(
  to: string | string[],
  content: EmailContent,
): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("send-email", {
    body: {
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
    },
  });

  if (error) {
    throw new Error(error.message ?? "Failed to send email");
  }
  return (data as any)?.id ?? null;
}

// Fire-and-forget: send, and if it fails just log it -- never throw into the
// calling flow. Use this at booking call sites.
export async function sendEmailQuietly(
  to: string | string[],
  content: EmailContent,
): Promise<void> {
  try {
    await sendEmail(to, content);
  } catch (e) {
    console.error("Email send failed (non-blocking):", e);
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(time: string): string {
  const t = (time ?? "").trim();
  // Already 12-hour (AM/PM)? normalize the meridiem casing.
  if (/[ap]\.?m\.?$/i.test(t)) {
    return t.replace(/\s*([ap])\.?m\.?$/i, (_m, p) => ` ${p.toUpperCase()}M`);
  }
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return t;
  const hour = parseInt(m[1], 10);
  const min = m[2];
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${min} ${period}`;
}

function deposit(total: number): number {
  return Math.round(total * 0.3);
}

function toText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&middot;/g, "\u00B7")
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .trim();
}

// ---------------------------------------------------------------------------
// Branded HTML shell
// ---------------------------------------------------------------------------

function buildEmail(opts: {
  preheader: string;
  heading: string;
  bodyHtml: string;
}): string {
  const { preheader, heading, bodyHtml } = opts;
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${heading}</title>
  </head>
  <body style="margin:0;padding:0;background:${BRAND.cream};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BRAND.charcoal};">
    <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream};padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${BRAND.white};border:1px solid ${BRAND.border};border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:${BRAND.charcoal};padding:28px 32px;text-align:center;">
                <div style="color:${BRAND.gold};font-size:22px;letter-spacing:2px;font-weight:600;">ZahBeauty</div>
                <div style="color:${BRAND.gold};opacity:0.8;font-size:10px;letter-spacing:3px;margin-top:4px;">NATURAL HAIR &middot; LONG ISLAND</div>
              </td>
            </tr>
            <tr><td style="height:4px;background:${BRAND.gold};"></td></tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 16px;font-size:22px;font-weight:600;color:${BRAND.charcoal};">${heading}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;border-top:1px solid ${BRAND.border};text-align:center;">
                <div style="font-size:12px;color:${BRAND.stone};line-height:18px;">
                  ZahBeauty &middot; Babylon, Long Island, NY<br/>
                  Questions? Reply to this email or call 347-339-3046.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function detailsBlock(data: BookingEmailData): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream};border:1px solid ${BRAND.border};border-radius:12px;margin:8px 0 20px;">
      <tr><td style="padding:16px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:${BRAND.charcoal};">
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Service</td><td align="right" style="padding:4px 0;font-weight:600;">${data.serviceName}</td></tr>
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Date</td><td align="right" style="padding:4px 0;font-weight:600;">${formatDate(data.appointmentDate)}</td></tr>
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Time</td><td align="right" style="padding:4px 0;font-weight:600;">${formatTime(data.appointmentTime)}</td></tr>
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Total</td><td align="right" style="padding:4px 0;font-weight:600;">$${data.totalPrice}</td></tr>
        </table>
      </td></tr>
    </table>`;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

// Booking RECEIVED -- sent right after the deposit is paid. Does NOT claim the
// appointment is confirmed (the studio confirms separately, which triggers
// buildBookingConfirmation). Reassures the client their deposit went through.
export function buildBookingReceived(data: BookingEmailData): EmailContent {
  const dep = deposit(data.totalPrice);
  const remaining = data.totalPrice - dep;
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      Hi ${data.clientName}, thanks for booking with ZahBeauty! We've received your
      deposit — your spot is being held while Freedza confirms your appointment.
      You'll get a confirmation email shortly.
    </p>
    ${detailsBlock(data)}
    <p style="margin:0 0 8px;font-size:14px;line-height:21px;color:${BRAND.stone};">
      A 30% deposit of <strong style="color:${BRAND.charcoal};">$${dep}</strong> has been paid.
      The remaining <strong style="color:${BRAND.charcoal};">$${remaining}</strong> is due at your appointment.
    </p>
    <p style="margin:16px 0 0;font-size:13px;line-height:20px;color:${BRAND.stone};">
      Need to make a change? Cancellations must be made at least 24 hours in advance.
      You can manage this booking in the ZahBeauty app.
    </p>`;
  const html = buildEmail({
    preheader: `We've received your deposit for ${data.serviceName} on ${formatDate(data.appointmentDate)}.`,
    heading: "Booking received",
    bodyHtml,
  });
  return {
    subject: `Booking received — ${data.serviceName}, ${formatDate(data.appointmentDate)}`,
    html,
    text: toText(html),
  };
}

// Booking CONFIRMED -- sent when the admin confirms the booking.
export function buildBookingConfirmation(data: BookingEmailData): EmailContent {
  const dep = deposit(data.totalPrice);
  const remaining = data.totalPrice - dep;
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      Hi ${data.clientName}, your appointment is confirmed. We can't wait to see you!
    </p>
    ${detailsBlock(data)}
    <p style="margin:0 0 8px;font-size:14px;line-height:21px;color:${BRAND.stone};">
      A 30% deposit of <strong style="color:${BRAND.charcoal};">$${dep}</strong> has been paid.
      The remaining <strong style="color:${BRAND.charcoal};">$${remaining}</strong> is due at your appointment.
    </p>
    <p style="margin:16px 0 0;font-size:13px;line-height:20px;color:${BRAND.stone};">
      Need to make a change? Cancellations must be made at least 24 hours in advance.
      You can manage this booking in the ZahBeauty app.
    </p>`;
  const html = buildEmail({
    preheader: `Your ${data.serviceName} appointment is confirmed for ${formatDate(data.appointmentDate)}.`,
    heading: "You're booked in",
    bodyHtml,
  });
  return {
    subject: `Booking confirmed — ${data.serviceName}, ${formatDate(data.appointmentDate)}`,
    html,
    text: toText(html),
  };
}

// Cancellation -- `byAdmin` changes the wording; `refunded` changes the deposit
// line (refunded in full vs non-refundable per the 24h policy).
export function buildCancellationEmail(
  data: BookingEmailData,
  byAdmin = false,
  refunded = false,
): EmailContent {
  const opening = byAdmin
    ? `Hi ${data.clientName}, ZahBeauty has cancelled the appointment below. ` +
      `We're sorry for any inconvenience — please reach out or rebook a new time that works for you.`
    : `Hi ${data.clientName}, your appointment has been cancelled.`;

  const depositLine = refunded
    ? `Your deposit has been refunded in full. It may take a few business days to ` +
      `appear on your statement.`
    : byAdmin
      ? `If a deposit was paid, it will be handled according to our cancellation policy.`
      : `Because this cancellation is within 24 hours of the appointment, the deposit ` +
        `is non-refundable per our cancellation policy. Questions? Just reply to this email.`;

  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      ${opening}
    </p>
    ${detailsBlock(data)}
    <p style="margin:0 0 8px;font-size:14px;line-height:21px;color:${BRAND.stone};">
      You can book a new time any time in the ZahBeauty app.
    </p>
    <p style="margin:16px 0 0;font-size:13px;line-height:20px;color:${BRAND.stone};">
      ${depositLine}
    </p>`;

  const html = buildEmail({
    preheader: byAdmin
      ? `ZahBeauty cancelled your ${data.serviceName} appointment on ${formatDate(data.appointmentDate)}.`
      : `Your ${data.serviceName} appointment on ${formatDate(data.appointmentDate)} was cancelled.`,
    heading: byAdmin
      ? "Appointment cancelled by ZahBeauty"
      : "Appointment cancelled",
    bodyHtml,
  });
  return {
    subject: `Cancelled — ${data.serviceName}, ${formatDate(data.appointmentDate)}`,
    html,
    text: toText(html),
  };
}

export function build24hReminder(data: BookingEmailData): EmailContent {
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      Hi ${data.clientName}, this is a friendly reminder about your appointment tomorrow.
    </p>
    ${detailsBlock(data)}
    <p style="margin:0 0 8px;font-size:14px;line-height:21px;color:${BRAND.stone};">
      Please arrive a few minutes early. If you need to cancel, note that
      cancellations must be made at least 24 hours in advance.
    </p>`;
  const html = buildEmail({
    preheader: `Reminder: ${data.serviceName} tomorrow at ${formatTime(data.appointmentTime)}.`,
    heading: "See you tomorrow",
    bodyHtml,
  });
  return {
    subject: `Reminder — ${data.serviceName} tomorrow at ${formatTime(data.appointmentTime)}`,
    html,
    text: toText(html),
  };
}

export function buildReviewPrompt(data: BookingEmailData): EmailContent {
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      Hi ${data.clientName}, thank you for visiting ZahBeauty! We hope you love your
      ${data.serviceName}.
    </p>
    <p style="margin:0 0 20px;font-size:14px;line-height:21px;color:${BRAND.stone};">
      Would you take a moment to leave a review? It helps Freedza a lot and helps
      new clients know what to expect. You can leave one from the ZahBeauty app.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;">
      <tr><td style="background:${BRAND.charcoal};border-radius:30px;">
        <span style="display:inline-block;padding:12px 28px;color:${BRAND.gold};font-size:13px;letter-spacing:1px;font-weight:600;">LEAVE A REVIEW IN THE APP</span>
      </td></tr>
    </table>`;
  const html = buildEmail({
    preheader: `How was your ${data.serviceName}? Leave Freedza a review.`,
    heading: "How was your visit?",
    bodyHtml,
  });
  return {
    subject: `How was your ${data.serviceName}?`,
    html,
    text: toText(html),
  };
}

// ---------------------------------------------------------------------------
// Convenience senders (build + send, non-blocking)
// ---------------------------------------------------------------------------

export async function sendBookingReceived(
  to: string,
  data: BookingEmailData,
): Promise<void> {
  await sendEmailQuietly(to, buildBookingReceived(data));
}

export async function sendBookingConfirmation(
  to: string,
  data: BookingEmailData,
): Promise<void> {
  await sendEmailQuietly(to, buildBookingConfirmation(data));
}

export async function sendCancellationEmail(
  to: string,
  data: BookingEmailData,
  byAdmin = false,
  refunded = false,
): Promise<void> {
  await sendEmailQuietly(to, buildCancellationEmail(data, byAdmin, refunded));
}

export async function send24hReminder(
  to: string,
  data: BookingEmailData,
): Promise<void> {
  await sendEmailQuietly(to, build24hReminder(data));
}

export async function sendReviewPrompt(
  to: string,
  data: BookingEmailData,
): Promise<void> {
  await sendEmailQuietly(to, buildReviewPrompt(data));
}