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
