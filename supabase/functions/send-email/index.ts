// supabase/functions/send-email/index.ts
// ----------------------------------------------------------------------------
// Edge Function that sends a transactional email via the Resend API.
//
// Runs on Deno (like create-payment-intent): raw fetch to the Resend REST
// endpoint, no npm SDK to bundle. The Resend key lives in Edge Function
// secrets and never ships in the app.
//
// The CLIENT never calls Resend directly. The app calls THIS function, which
// holds the secret key server-side and sets the From + Reply-To.
//
// Request body (JSON): { to, subject, html, text? }
//
// Secrets (already set via `supabase secrets set`):
//   RESEND_API_KEY   - the re_... key (required)
//   RESEND_FROM      - verified From, e.g. "ZahBeauty <bookings@send.zahbeauty.beauty>"
//   RESEND_REPLY_TO  - optional; where client replies go (e.g. zahbeauty3@gmail.com).
//                      If unset, no reply-to header is added.
// ----------------------------------------------------------------------------

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

const RESEND_ENDPOINT = "https://api.resend.com/emails";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SendEmailBody = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM");
  const replyTo = Deno.env.get("RESEND_REPLY_TO"); // optional

  if (!apiKey) {
    console.error("send-email: RESEND_API_KEY is not set");
    return json({ error: "Email service not configured." }, 500);
  }
  if (!from) {
    console.error("send-email: RESEND_FROM is not set");
    return json({ error: "Email sender not configured." }, 500);
  }

  let payload: SendEmailBody;
  try {
    payload = (await req.json()) as SendEmailBody;
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const { to, subject, html, text } = payload ?? {};

  if (!to || (Array.isArray(to) && to.length === 0)) {
    return json({ error: "Missing recipient (to)." }, 400);
  }
  if (!subject) {
    return json({ error: "Missing subject." }, 400);
  }
  if (!html) {
    return json({ error: "Missing html body." }, 400);
  }

  try {
    const resendRes = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        ...(text ? { text } : {}),
        // Resend expects reply_to (snake_case). Only include if configured.
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });

    const data = await resendRes.json().catch(() => ({}));

    if (!resendRes.ok) {
      console.error("send-email: Resend error", resendRes.status, data);
      return json(
        { error: (data as any)?.message ?? "Failed to send email." },
        resendRes.status,
      );
    }

    return json({ id: (data as any)?.id ?? null }, 200);
  } catch (e) {
    console.error("send-email: unexpected error", e);
    return json({ error: "Unexpected error sending email." }, 500);
  }
});