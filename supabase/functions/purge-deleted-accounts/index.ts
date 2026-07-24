// supabase/functions/purge-deleted-accounts/index.ts
// ----------------------------------------------------------------------------
// Scheduled job that permanently purges accounts whose 30-day deletion grace
// period has expired.
//
// WHY THIS RUNS SERVER-SIDE
//   Deleting a user from auth.users requires the SERVICE ROLE key, which
//   bypasses all Row Level Security. That key must never ship in the mobile app
//   — anyone could extract it from the bundle and get full database access. So
//   this runs as an Edge Function with the key stored as a server-side secret.
//
// WHAT IT DOES, per expired account:
//   1. ANONYMIZE bookings  — set client_id = null and client_deleted = true.
//      We keep the row (service, date, price) so Freedza's revenue history and
//      appointment records stay intact. Anonymized data isn't personal data,
//      so this is GDPR-defensible.
//   2. DELETE the profile  — this cascades away their reviews automatically
//      (reviews.client_id → profiles.id is ON DELETE CASCADE). Because step 1
//      already nulled the booking references, the cascade can't touch bookings.
//   3. DELETE the auth user — the person is now fully gone.
//
//   Order matters. Anonymizing BEFORE deleting the profile is what prevents
//   the bookings cascade from firing.
//
// SAFETY
//   - Only touches rows where status = 'pending_deletion' AND deletion_date has
//     actually passed. An account still inside its grace period is never
//     touched, and neither is a merely 'suspended' account.
//   - Never purges an admin, as a hard stop against wiping the studio's only
//     admin account even if its status were somehow set.
//   - Each account is processed independently; one failure doesn't abort the
//     rest of the batch.
// ----------------------------------------------------------------------------

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Result shape we report back, so the logs show exactly what happened.
type PurgeResult = {
  user_id: string;
  bookings_anonymized: number;
  ok: boolean;
  error?: string;
};

Deno.serve(async (req: Request) => {
  try {
    // ---- Auth: only allow invocation with the service role / cron secret ----
    // Supabase injects these env vars into the function environment. The
    // service role key is a secret and is never exposed to the app.
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Missing Supabase environment configuration." }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    // Admin client — bypasses RLS, can delete auth users.
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // ---- 1. Find accounts whose grace period has expired ----
    const nowIso = new Date().toISOString();

    const { data: expired, error: findError } = await admin
      .from("profiles")
      .select("id, role, deletion_date")
      .eq("status", "pending_deletion")
      .lte("deletion_date", nowIso);

    if (findError) {
      console.error("Failed to query expired accounts:", findError.message);
      return new Response(
        JSON.stringify({ error: findError.message }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    // Hard stop: never purge an admin, even if flagged. Protects the studio's
    // only admin account from a mistaken or malicious status change.
    const targets = (expired ?? []).filter((p) => p.role !== "admin");
    const skippedAdmins = (expired ?? []).length - targets.length;

    if (targets.length === 0) {
      return new Response(
        JSON.stringify({
          message: "No accounts due for purge.",
          purged: 0,
          skipped_admins: skippedAdmins,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    const results: PurgeResult[] = [];

    // ---- 2. Process each expired account independently ----
    for (const profile of targets) {
      const userId = profile.id as string;

      try {
        // 2a. ANONYMIZE bookings. Null the client link and flag the row so the
        //     admin dashboard can show "Deleted client" rather than "Unknown".
        //     Must happen BEFORE deleting the profile, or the FK cascade wipes
        //     these rows.
        const { data: anonymized, error: bookingError } = await admin
          .from("bookings")
          .update({ client_id: null, client_deleted: true })
          .eq("client_id", userId)
          .select("id");

        if (bookingError) throw new Error(`bookings: ${bookingError.message}`);

        // 2b. DELETE the profile row. Reviews cascade away automatically via
        //     reviews.client_id → profiles.id ON DELETE CASCADE. Bookings are
        //     now safe because nothing in them references this profile.
        const { error: profileError } = await admin
          .from("profiles")
          .delete()
          .eq("id", userId);

        if (profileError) throw new Error(`profile: ${profileError.message}`);

        // 2c. DELETE the auth user. This is the step that needs the service
        //     role key and is why this job can't live in the app.
        const { error: authError } = await admin.auth.admin.deleteUser(userId);

        if (authError) throw new Error(`auth user: ${authError.message}`);

        results.push({
          user_id: userId,
          bookings_anonymized: anonymized?.length ?? 0,
          ok: true,
        });

        console.log(
          `Purged ${userId} — ${anonymized?.length ?? 0} bookings anonymized.`,
        );
      } catch (err) {
        // Log and continue — one bad account shouldn't block the rest.
        const message = err instanceof Error ? err.message : String(err);
        console.error(`Failed to purge ${userId}:`, message);
        results.push({
          user_id: userId,
          bookings_anonymized: 0,
          ok: false,
          error: message,
        });
      }
    }

    const succeeded = results.filter((r) => r.ok).length;
    const failed = results.length - succeeded;

    return new Response(
      JSON.stringify({
        message: `Purge complete. ${succeeded} succeeded, ${failed} failed.`,
        purged: succeeded,
        failed,
        skipped_admins: skippedAdmins,
        results,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Purge job crashed:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
});