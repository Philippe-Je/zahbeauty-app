// lib/account.ts
// ----------------------------------------------------------------------------
// Account management: suspension, deletion (with a 30-day grace period), and
// GDPR/CCPA data export. Same pattern as lib/services.ts — screens call these
// instead of scattering Supabase calls around.
//
// STATUS MODEL (profiles.status):
//   'active'           - normal
//   'suspended'        - user paused their account; reactivate by logging in
//   'pending_deletion' - deletion requested; profiles.deletion_date is 30 days
//                        out. A scheduled job purges after that. Cancellable
//                        any time before the date.
// ----------------------------------------------------------------------------

import { supabase } from "./supabase";

// How long a user has to change their mind before the purge runs.
export const DELETION_GRACE_DAYS = 30;

export type AccountStatus = "active" | "suspended" | "pending_deletion";

export type AccountState = {
  status: AccountStatus;
  deletion_date: string | null;
};

// ----------------------------------------------------------------------------
// READ
// ----------------------------------------------------------------------------

// Fetch the current user's account status. Used by the profile screen and (in a
// later stage) by the login routing to decide whether to show the app or the
// reactivation screen.
export async function getAccountState(): Promise<AccountState | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("status, deletion_date")
    .eq("id", user.id)
    .single();

  if (error) throw error;
  return data as AccountState;
}

// ----------------------------------------------------------------------------
// SUSPEND
// ----------------------------------------------------------------------------

// Pause the account. The auth user still exists, so they can log back in — the
// login routing (later stage) will offer to reactivate. Nothing is deleted.
export async function suspendAccount(): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  const { error } = await supabase
    .from("profiles")
    .update({ status: "suspended", deletion_date: null })
    .eq("id", user.id);

  if (error) throw error;
}

// ----------------------------------------------------------------------------
// DELETE (soft, with grace period)
// ----------------------------------------------------------------------------

// Request deletion. This does NOT delete anything yet — it flags the account and
// starts a 30-day clock. A scheduled server-side job (later stage) does the
// actual purge once deletion_date passes. Until then the user can cancel.
export async function requestAccountDeletion(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  // Compute the date the grace period ends.
  const deletionDate = new Date();
  deletionDate.setDate(deletionDate.getDate() + DELETION_GRACE_DAYS);

  const { error } = await supabase
    .from("profiles")
    .update({
      status: "pending_deletion",
      deletion_date: deletionDate.toISOString(),
    })
    .eq("id", user.id);

  if (error) throw error;
  return deletionDate.toISOString();
}

// ----------------------------------------------------------------------------
// REACTIVATE
// ----------------------------------------------------------------------------

// Undo a suspension or a pending deletion — back to a normal active account.
// Clears deletion_date so the scheduled purge won't pick it up.
export async function reactivateAccount(): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  const { error } = await supabase
    .from("profiles")
    .update({ status: "active", deletion_date: null })
    .eq("id", user.id);

  if (error) throw error;
}

// ----------------------------------------------------------------------------
// DATA EXPORT (GDPR / CCPA right to data portability)
// ----------------------------------------------------------------------------

// Everything we hold about this user, assembled into one object. We pull the
// profile, their bookings, and their reviews. Note we deliberately do NOT
// include payment card details — we never store those; Stripe does.
export async function exportUserData(): Promise<Record<string, any>> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  // Profile row.
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  // All bookings this user made.
  const { data: bookings } = await supabase
    .from("bookings")
    .select("*")
    .eq("client_id", user.id)
    .order("appointment_date", { ascending: false });

  // All reviews this user left.
  const { data: reviews } = await supabase
    .from("reviews")
    .select("*")
    .eq("client_id", user.id)
    .order("created_at", { ascending: false });

  return {
    export_generated_at: new Date().toISOString(),
    note:
      "This is a complete copy of the personal data ZahBeauty holds about you. " +
      "Payment card details are not included because we never store them — " +
      "card data is handled directly by Stripe.",
    account: {
      user_id: user.id,
      email: user.email,
      created_at: user.created_at,
    },
    profile: profile ?? null,
    bookings: bookings ?? [],
    reviews: reviews ?? [],
  };
}

// ----------------------------------------------------------------------------
// READABLE EXPORT FORMATTING
// ----------------------------------------------------------------------------
// Turns the raw export object into a plain-text document a non-technical person
// can actually read. Raw JSON technically satisfies data portability, but a
// client opening a wall of braces and quotes learns nothing — this reads like a
// statement instead.
// ----------------------------------------------------------------------------

// Format an ISO date string as "March 14, 2026". Falls back to a dash if the
// value is missing or unparseable.
function prettyDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

// Format a booking's time-of-day. Times are stored as "14:30"; show "2:30 PM".
function prettyTime(value: string | null | undefined): string {
  if (!value) return "—";
  const [hStr, mStr] = value.split(":");
  const hour = parseInt(hStr, 10);
  if (isNaN(hour)) return value;
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12}:${mStr ?? "00"} ${suffix}`;
}

// Section heading with an underline, e.g.
//   YOUR ACCOUNT
//   ────────────
function heading(text: string): string {
  return `\n${text}\n${"─".repeat(text.length)}\n`;
}

// Build the full readable document from the raw export object.
// Kept as a plain-text fallback. The profile screen now exports the branded
// PDF built by formatExportAsHtml below.
export function formatExportAsText(data: Record<string, any>): string {
  const lines: string[] = [];

  // --- Header ---
  lines.push("ZAHBEAUTY — YOUR PERSONAL DATA");
  lines.push("=".repeat(30));
  lines.push("");
  lines.push(`Generated: ${prettyDate(data.export_generated_at)}`);
  lines.push("");
  lines.push(
    "This document contains all the personal information ZahBeauty holds",
  );
  lines.push(
    "about you. Your payment card details are NOT included, because we never",
  );
  lines.push("store them — card payments are handled directly by Stripe.");

  // --- Account ---
  lines.push(heading("YOUR ACCOUNT"));
  lines.push(`Name:           ${data.profile?.full_name ?? "—"}`);
  lines.push(`Email:          ${data.account?.email ?? "—"}`);
  lines.push(`Phone:          ${data.profile?.phone ?? "—"}`);
  lines.push(`Member since:   ${prettyDate(data.account?.created_at)}`);
  lines.push(`Account status: ${data.profile?.status ?? "active"}`);

  // --- Appointments ---
  const bookings: any[] = data.bookings ?? [];
  lines.push(heading(`YOUR APPOINTMENTS (${bookings.length})`));

  if (bookings.length === 0) {
    lines.push("You have no appointments on record.");
  } else {
    bookings.forEach((b, i) => {
      lines.push(`${i + 1}. ${b.service_name ?? "Service"}`);
      lines.push(`   Date:     ${prettyDate(b.appointment_date)}`);
      lines.push(`   Time:     ${prettyTime(b.appointment_time)}`);
      lines.push(`   Status:   ${b.status ?? "—"}`);
      lines.push(`   Total:    $${b.total_price ?? 0}`);
      if (b.deposit_amount != null) {
        lines.push(`   Deposit:  $${b.deposit_amount}`);
      }
      // Add-ons are stored as an array of service ids.
      if (Array.isArray(b.addons) && b.addons.length > 0) {
        lines.push(`   Add-ons:  ${b.addons.join(", ")}`);
      }
      lines.push("");
    });
  }

  // --- Reviews ---
  const reviews: any[] = data.reviews ?? [];
  lines.push(heading(`YOUR REVIEWS (${reviews.length})`));

  if (reviews.length === 0) {
    lines.push("You have not left any reviews.");
  } else {
    reviews.forEach((r, i) => {
      const stars = "★".repeat(r.rating ?? 0) + "☆".repeat(5 - (r.rating ?? 0));
      lines.push(`${i + 1}. ${r.service_name ?? "Service"}`);
      lines.push(`   Rating:   ${stars}  (${r.rating ?? "—"}/5)`);
      lines.push(`   Date:     ${prettyDate(r.created_at)}`);
      if (r.comment) {
        lines.push(`   Comment:  "${r.comment}"`);
      }
      if (r.improvement) {
        lines.push(`   Feedback: ${r.improvement}`);
      }
      lines.push("");
    });
  }

  // --- Footer ---
  lines.push(heading("QUESTIONS?"));
  lines.push("If you have any questions about your data, or would like it");
  lines.push(
    "corrected or deleted, contact ZahBeauty at zahbeauty3@gmail.com.",
  );
  lines.push("");
  lines.push(
    "You can also delete your account at any time from the app, under",
  );
  lines.push("Profile → Account Settings → Delete Account.");
  lines.push("");

  return lines.join("\n");
}

// ----------------------------------------------------------------------------
// BRANDED PDF EXPORT (HTML)
// ----------------------------------------------------------------------------
// Same data as formatExportAsText, laid out as a styled HTML page that
// expo-print turns into a PDF. Uses the app's brand: charcoal header with the
// gold wordmark, cream cards, Cormorant Garamond headings and DM Sans body.
// The Google Fonts may not load during PDF rendering, so every font has a
// close fallback (Georgia for headings, the system font for body text).
// ----------------------------------------------------------------------------

// Brand colors, matching constants/theme.ts.
const BRAND = {
  charcoal: "#1C1C1C",
  gold: "#C9A96E",
  goldText: "#8A6A36",
  cream: "#FAF7F2",
  stone: "#8A8A8A",
  border: "#E8E3DC",
  red: "#C0392B",
};

// Status badge colors, in line with the status colors used in the app.
const STATUS_STYLE: Record<string, { label: string; color: string; bg: string }> =
  {
    pending: { label: "Pending", color: "#6F6F6F", bg: "#EFEDEA" },
    confirmed: { label: "Confirmed", color: BRAND.goldText, bg: "#F4ECDD" },
    completed: { label: "Completed", color: BRAND.charcoal, bg: BRAND.border },
    cancelled: { label: "Cancelled", color: BRAND.red, bg: "#FBEAEA" },
  };

// Readable labels for profiles.status.
const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  active: "Active",
  suspended: "Suspended",
  pending_deletion: "Scheduled for deletion",
};

// Escape user-entered text (names, review comments) so it can't break the
// HTML layout.
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// One label/value row inside a card.
function row(label: string, value: string): string {
  return `<tr><td class="label">${label}</td><td class="value">${value}</td></tr>`;
}

// Gold filled stars plus light empty stars, e.g. 4 of 5.
function starsHtml(rating: number): string {
  const r = Math.max(0, Math.min(5, rating || 0));
  return (
    `<span class="star-on">${"★".repeat(r)}</span>` +
    `<span class="star-off">${"★".repeat(5 - r)}</span>`
  );
}

// Deposit line for a booking: amount plus whether it was paid or refunded.
// Falls back to the same 30% rule the app charges with when the row has no
// stored deposit_amount.
function depositHtml(b: any): string {
  if (!b.deposit_paid) return "Not paid";
  const amount = b.deposit_amount ?? Math.round((b.total_price ?? 0) * 0.3);
  return b.deposit_refunded ? `$${amount} (refunded)` : `$${amount} paid`;
}

// Build the full branded HTML document from the raw export object.
export function formatExportAsHtml(data: Record<string, any>): string {
  const bookings: any[] = data.bookings ?? [];
  const reviews: any[] = data.reviews ?? [];
  const accountStatus =
    ACCOUNT_STATUS_LABEL[data.profile?.status ?? "active"] ??
    escapeHtml(data.profile?.status);

  // --- Appointment cards ---
  const bookingsHtml =
    bookings.length === 0
      ? `<div class="empty">You have no appointments on record.</div>`
      : bookings
          .map((b) => {
            const s = STATUS_STYLE[b.status] ?? {
              label: escapeHtml(b.status ?? "Unknown"),
              color: BRAND.stone,
              bg: BRAND.border,
            };
            const addons =
              Array.isArray(b.addons) && b.addons.length > 0
                ? row("Add-ons", escapeHtml(b.addons.join(", ")))
                : "";
            return `
              <div class="card">
                <div class="card-head">
                  <div class="card-title">${escapeHtml(b.service_name ?? "Service")}</div>
                  <span class="badge" style="color:${s.color};background:${s.bg};">${s.label}</span>
                </div>
                <table class="rows">
                  ${row("Date", prettyDate(b.appointment_date))}
                  ${row("Time", prettyTime(b.appointment_time))}
                  ${row("Total", `$${b.total_price ?? 0}`)}
                  ${row("Deposit", depositHtml(b))}
                  ${addons}
                </table>
              </div>`;
          })
          .join("");

  // --- Review cards ---
  const reviewsHtml =
    reviews.length === 0
      ? `<div class="empty">You have not left any reviews.</div>`
      : reviews
          .map(
            (r) => `
              <div class="card">
                <div class="card-head">
                  <div class="card-title">${escapeHtml(r.service_name ?? "Service")}</div>
                  <div class="stars">${starsHtml(r.rating)} <span class="rating-num">${r.rating ?? "-"}/5</span></div>
                </div>
                ${r.comment ? `<p class="comment">&ldquo;${escapeHtml(r.comment)}&rdquo;</p>` : ""}
                ${
                  r.improvement
                    ? `<div class="tags">${String(r.improvement)
                        .split(", ")
                        .map((t: string) => `<span class="tag">${escapeHtml(t)}</span>`)
                        .join("")}</div>`
                    : ""
                }
                <div class="small">${prettyDate(r.created_at)}</div>
              </div>`,
          )
          .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet" />
<style>
  @page { size: letter; margin: 0.5in; }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body {
    margin: 0;
    color: ${BRAND.charcoal};
    font-family: "DM Sans", -apple-system, "Helvetica Neue", Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.55;
  }
  .serif { font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif; }

  /* Header: same charcoal band and gold wordmark as the emails */
  .masthead {
    background: ${BRAND.charcoal};
    border-radius: 12px;
    border-bottom: 3px solid ${BRAND.gold};
    padding: 26px 20px 22px;
    text-align: center;
  }
  .wordmark { font-size: 30pt; font-weight: 500; color: ${BRAND.gold}; line-height: 1; }
  .tagline { margin-top: 8px; font-size: 7.5pt; letter-spacing: 3px; color: ${BRAND.gold}; opacity: 0.8; }

  .title { font-size: 24pt; font-weight: 500; margin: 26px 0 2px; }
  .meta { color: ${BRAND.stone}; font-size: 9.5pt; }

  .intro {
    margin: 18px 0 6px;
    padding: 12px 16px;
    background: ${BRAND.cream};
    border-left: 3px solid ${BRAND.gold};
    border-radius: 0 8px 8px 0;
    font-size: 9.5pt;
  }

  .section { margin-top: 24px; }
  .section-label {
    display: flex;
    justify-content: space-between;
    font-size: 8pt;
    letter-spacing: 2.5px;
    text-transform: uppercase;
    color: ${BRAND.stone};
    border-bottom: 1px solid ${BRAND.border};
    padding-bottom: 6px;
    margin-bottom: 12px;
  }
  .section-label .count { color: ${BRAND.goldText}; }

  .card {
    background: ${BRAND.cream};
    border: 1px solid ${BRAND.border};
    border-radius: 10px;
    padding: 14px 16px;
    margin-bottom: 10px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
  }
  .card-title { font-weight: 700; font-size: 11pt; }

  .badge {
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    padding: 3px 10px;
    border-radius: 20px;
  }

  .rows { width: 100%; border-collapse: collapse; }
  .rows td { padding: 3px 0; vertical-align: top; }
  .rows .label { color: ${BRAND.stone}; width: 38%; }
  .rows .value { text-align: right; font-weight: 500; }

  .stars { font-size: 11pt; letter-spacing: 1px; white-space: nowrap; }
  .star-on { color: ${BRAND.gold}; }
  .star-off { color: ${BRAND.border}; }
  .rating-num { font-size: 8.5pt; color: ${BRAND.stone}; letter-spacing: 0; margin-left: 4px; }

  .comment { font-style: italic; margin: 4px 0 8px; }
  .tags { margin-bottom: 8px; }
  .tag {
    display: inline-block;
    font-size: 8pt;
    color: ${BRAND.red};
    background: #FFF0F0;
    border: 1px solid #E8C4C4;
    border-radius: 8px;
    padding: 2px 8px;
    margin: 0 4px 4px 0;
  }
  .small { font-size: 8.5pt; color: ${BRAND.stone}; }

  .empty {
    padding: 14px 16px;
    background: ${BRAND.cream};
    border: 1px dashed ${BRAND.border};
    border-radius: 10px;
    color: ${BRAND.stone};
    font-style: italic;
  }

  .footer {
    margin-top: 30px;
    padding-top: 14px;
    border-top: 1px solid ${BRAND.border};
    text-align: center;
    font-size: 8.5pt;
    color: ${BRAND.stone};
    break-inside: avoid;
  }
  .footer strong { color: ${BRAND.charcoal}; }
  .footer a { color: ${BRAND.goldText}; text-decoration: none; }
</style>
</head>
<body>

  <div class="masthead">
    <div class="wordmark serif">ZahBeauty</div>
    <div class="tagline">NATURAL HAIR &middot; PHILADELPHIA</div>
  </div>

  <div class="title serif">Your Personal Data</div>
  <div class="meta">Generated ${prettyDate(data.export_generated_at)}</div>

  <div class="intro">
    This document contains all the personal information ZahBeauty holds about you.
    Your payment card details are not included, because we never store them.
    Card payments are handled directly by Stripe.
  </div>

  <div class="section">
    <div class="section-label"><span>Your Account</span></div>
    <div class="card">
      <table class="rows">
        ${row("Name", escapeHtml(data.profile?.full_name ?? "-"))}
        ${row("Email", escapeHtml(data.account?.email ?? "-"))}
        ${row("Phone", escapeHtml(data.profile?.phone ?? "-"))}
        ${row("Member since", prettyDate(data.account?.created_at))}
        ${row("Account status", accountStatus)}
      </table>
    </div>
  </div>

  <div class="section">
    <div class="section-label"><span>Your Appointments</span><span class="count">${bookings.length}</span></div>
    ${bookingsHtml}
  </div>

  <div class="section">
    <div class="section-label"><span>Your Reviews</span><span class="count">${reviews.length}</span></div>
    ${reviewsHtml}
  </div>

  <div class="footer">
    <strong>Questions about your data?</strong><br />
    To have it corrected or deleted, contact ZahBeauty at
    <a href="mailto:zahbeauty3@gmail.com">zahbeauty3@gmail.com</a>.<br />
    You can also delete your account any time in the app under
    Profile &rarr; Account Settings &rarr; Delete Account.
  </div>

</body>
</html>`;
}