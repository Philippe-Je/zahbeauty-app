// supabase/functions/send-scheduled-emails/index.ts
// ----------------------------------------------------------------------------
// Runs daily (via pg_cron) to send the two time-based emails that can't fire
// from the app because it isn't open at the right moment:
//
//   - 24h reminder   -> bookings whose appointment is TOMORROW
//   - review prompt   -> bookings whose appointment was YESTERDAY, with no
//                        review yet
//
// Idempotent: each booking has reminder_sent / review_prompt_sent flags. We
// only send where the flag is false, then flip it, so re-runs never double-send.
//
// Self-contained like the purge function: Deno, service-role key injected
// server-side, raw fetch to Resend. The email templates are inlined here
// (Edge Functions can't import the app's lib/email.ts) and mirror its look.
//
// Secrets used (already set): RESEND_API_KEY, RESEND_FROM, RESEND_REPLY_TO
// (optional). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by the
// platform.
// ----------------------------------------------------------------------------

import { createClient } from "jsr:@supabase/supabase-js@2";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

const RESEND_ENDPOINT = "https://api.resend.com/emails";

const BRAND = {
  charcoal: "#1C1C1C",
  gold: "#C9A96E",
  cream: "#FAF7F2",
  stone: "#8A8A8A",
  border: "#E8E3DC",
  white: "#FFFFFF",
};

// ---------------------------------------------------------------------------
// Date + time helpers
// ---------------------------------------------------------------------------

// YYYY-MM-DD for a date offset by `days` from today (UTC-based; booking dates
// are stored as plain dates so UTC day math is fine for a day-granular match).
function dateStr(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().split("T")[0];
}

function formatDate(ds: string): string {
  const d = new Date(ds + "T00:00:00");
  if (isNaN(d.getTime())) return ds;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

// appointment_time is stored inconsistently — some rows are 24h ("15:00"),
// some are already 12h ("5:00 PM"). Normalize both to a clean "5:00 PM".
function formatTime(time: string): string {
  if (!time) return time;
  const t = time.trim();

  // Already 12-hour (contains AM/PM)? Return as-is (uppercased meridiem).
  if (/[ap]\.?m\.?$/i.test(t)) {
    return t.replace(/\s*([ap])\.?m\.?$/i, (_m, p) => ` ${p.toUpperCase()}M`);
  }

  // 24-hour "HH:MM" -> "H:MM AM/PM"
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return t; // unknown format, leave it
  const hour = parseInt(m[1], 10);
  const min = m[2];
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${min} ${period}`;
}

// ---------------------------------------------------------------------------
// Branded HTML shell (mirrors lib/email.ts)
// ---------------------------------------------------------------------------

type BookingEmailData = {
  clientName: string;
  serviceName: string;
  appointmentDate: string;
  appointmentTime: string;
  totalPrice: number;
};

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
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${BRAND.white};border:1px solid ${BRAND.border};border-radius:16px;overflow:hidden;">
          <tr><td style="background:${BRAND.charcoal};padding:28px 32px;text-align:center;">
            <div style="color:${BRAND.gold};font-size:22px;letter-spacing:2px;font-weight:600;">ZahBeauty</div>
            <div style="color:${BRAND.gold};opacity:0.8;font-size:10px;letter-spacing:3px;margin-top:4px;">NATURAL HAIR &middot; LONG ISLAND</div>
          </td></tr>
          <tr><td style="height:4px;background:${BRAND.gold};"></td></tr>
          <tr><td style="padding:32px;">
            <h1 style="margin:0 0 16px;font-size:22px;font-weight:600;color:${BRAND.charcoal};">${heading}</h1>
            ${bodyHtml}
          </td></tr>
          <tr><td style="padding:20px 32px;border-top:1px solid ${BRAND.border};text-align:center;">
            <div style="font-size:12px;color:${BRAND.stone};line-height:18px;">
              ZahBeauty &middot; Babylon, Long Island, NY<br/>
              Questions? Reply to this email or call 347-339-3046.
            </div>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

function detailsBlock(d: BookingEmailData): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream};border:1px solid ${BRAND.border};border-radius:12px;margin:8px 0 20px;">
      <tr><td style="padding:16px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:${BRAND.charcoal};">
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Service</td><td align="right" style="padding:4px 0;font-weight:600;">${d.serviceName}</td></tr>
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Date</td><td align="right" style="padding:4px 0;font-weight:600;">${formatDate(d.appointmentDate)}</td></tr>
          <tr><td style="padding:4px 0;color:${BRAND.stone};">Time</td><td align="right" style="padding:4px 0;font-weight:600;">${formatTime(d.appointmentTime)}</td></tr>
        </table>
      </td></tr>
    </table>`;
}

function build24hReminder(d: BookingEmailData) {
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      Hi ${d.clientName}, this is a friendly reminder about your appointment tomorrow.
    </p>
    ${detailsBlock(d)}
    <p style="margin:0 0 8px;font-size:14px;line-height:21px;color:${BRAND.stone};">
      Please arrive a few minutes early. If you need to cancel, note that
      cancellations must be made at least 24 hours in advance.
    </p>`;
  const html = buildEmail({
    preheader: `Reminder: ${d.serviceName} tomorrow at ${formatTime(d.appointmentTime)}.`,
    heading: "See you tomorrow",
    bodyHtml,
  });
  return {
    subject: `Reminder — ${d.serviceName} tomorrow at ${formatTime(d.appointmentTime)}`,
    html,
  };
}

function buildReviewPrompt(d: BookingEmailData) {
  const bodyHtml = `
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;">
      Hi ${d.clientName}, thank you for visiting ZahBeauty! We hope you love your
      ${d.serviceName}.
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
    preheader: `How was your ${d.serviceName}? Leave Freedza a review.`,
    heading: "How was your visit?",
    bodyHtml,
  });
  return { subject: `How was your ${d.serviceName}?`, html };
}

// ---------------------------------------------------------------------------
// Resend send
// ---------------------------------------------------------------------------

async function sendViaResend(
  apiKey: string,
  from: string,
  replyTo: string | undefined,
  to: string,
  subject: string,
  html: string,
): Promise<boolean> {
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      console.error("Resend error", res.status, (data as any)?.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("Resend send failed", e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

type BookingRow = {
  id: string;
  client_email: string | null;
  service_name: string;
  appointment_date: string;
  appointment_time: string;
  total_price: number;
  status: string;
  profiles: { full_name: string | null } | null;
};

Deno.serve(async () => {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  const replyTo = Deno.env.get("RESEND_REPLY_TO");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!apiKey || !from || !supabaseUrl || !serviceKey) {
    console.error("send-scheduled-emails: missing required env");
    return new Response(
      JSON.stringify({ error: "Function not configured." }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  const tomorrow = dateStr(1);
  const yesterday = dateStr(-1);

  let remindersSent = 0;
  let reviewsSent = 0;
  const errors: string[] = [];

  // --- 1. 24h reminders: appointment tomorrow, not cancelled, not yet sent ---
  const { data: reminderRows, error: remErr } = await supabase
    .from("bookings")
    .select(
      "id, client_email, service_name, appointment_date, appointment_time, total_price, status, profiles(full_name)",
    )
    .eq("appointment_date", tomorrow)
    .eq("reminder_sent", false)
    .neq("status", "cancelled");

  if (remErr) {
    errors.push(`reminder query: ${remErr.message}`);
  } else {
    for (const b of (reminderRows ?? []) as BookingRow[]) {
      if (!b.client_email) {
        // No email on this booking (pre-column or purged) — mark sent so we
        // don't re-check it every day, and skip.
        await supabase
          .from("bookings")
          .update({ reminder_sent: true })
          .eq("id", b.id);
        continue;
      }
      const { subject, html } = build24hReminder({
        clientName: b.profiles?.full_name || "there",
        serviceName: b.service_name,
        appointmentDate: b.appointment_date,
        appointmentTime: b.appointment_time,
        totalPrice: b.total_price,
      });
      const ok = await sendViaResend(
        apiKey,
        from,
        replyTo,
        b.client_email,
        subject,
        html,
      );
      if (ok) {
        await supabase
          .from("bookings")
          .update({ reminder_sent: true })
          .eq("id", b.id);
        remindersSent++;
      } else {
        errors.push(`reminder send for ${b.id}`);
      }
    }
  }

  // --- 2. Review prompts: appointment was yesterday, not cancelled, no review
  //        yet, not yet prompted. We send regardless of whether Freedza marked
  //        it complete (she might forget); keying off the past date is enough.
  const { data: reviewRows, error: revErr } = await supabase
    .from("bookings")
    .select(
      "id, client_email, service_name, appointment_date, appointment_time, total_price, status, profiles(full_name)",
    )
    .eq("appointment_date", yesterday)
    .eq("review_prompt_sent", false)
    .neq("status", "cancelled");

  if (revErr) {
    errors.push(`review query: ${revErr.message}`);
  } else {
    for (const b of (reviewRows ?? []) as BookingRow[]) {
      // Skip (and mark) if a review already exists for this booking.
      const { data: existing } = await supabase
        .from("reviews")
        .select("id")
        .eq("booking_id", b.id)
        .maybeSingle();

      if (existing || !b.client_email) {
        await supabase
          .from("bookings")
          .update({ review_prompt_sent: true })
          .eq("id", b.id);
        continue;
      }

      const { subject, html } = buildReviewPrompt({
        clientName: b.profiles?.full_name || "there",
        serviceName: b.service_name,
        appointmentDate: b.appointment_date,
        appointmentTime: b.appointment_time,
        totalPrice: b.total_price,
      });
      const ok = await sendViaResend(
        apiKey,
        from,
        replyTo,
        b.client_email,
        subject,
        html,
      );
      if (ok) {
        await supabase
          .from("bookings")
          .update({ review_prompt_sent: true })
          .eq("id", b.id);
        reviewsSent++;
      } else {
        errors.push(`review send for ${b.id}`);
      }
    }
  }

  const result = {
    date: new Date().toISOString(),
    reminders_sent: remindersSent,
    reviews_sent: reviewsSent,
    errors,
  };
  console.log("send-scheduled-emails:", JSON.stringify(result));

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});