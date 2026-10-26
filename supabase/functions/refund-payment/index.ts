// @ts-nocheck
// supabase/functions/refund-payment/index.ts
// ----------------------------------------------------------------------------
// Runs on Deno in Supabase Edge Functions. The editor may flag the esm.sh
// import, `Deno`, and `req` types because it checks against Node — that's
// cosmetic; it runs fine in the Deno runtime (same as create-payment-intent).
// The @ts-nocheck above silences those local-only squiggles.
//
// Issues a full refund on a deposit. Called when a booking is cancelled in a
// way that warrants a refund:
//   - the admin (Freedza) cancels any booking  -> always refund
//   - the client cancels 24h+ before the start -> refund (the client code only
//     calls this when within policy)
//
// Holds the Stripe secret key server-side (same pattern as create-payment-intent).
//
// Request body: { paymentIntentId: string }
// ----------------------------------------------------------------------------

import Stripe from "https://esm.sh/stripe@13.3.0?target=deno";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "", {
  apiVersion: "2023-10-16",
  httpClient: Stripe.createFetchHttpClient(),
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { paymentIntentId } = await req.json();

    if (!paymentIntentId || typeof paymentIntentId !== "string") {
      return new Response(
        JSON.stringify({ error: "Missing paymentIntentId." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Full refund of the payment intent. Stripe refunds the full captured
    // amount when `amount` is omitted.
    const refund = await stripe.refunds.create({
      payment_intent: paymentIntentId,
    });

    return new Response(
      JSON.stringify({ refundId: refund.id, status: refund.status }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    // Common cases: already refunded, or an unknown/!succeeded intent. The app
    // logs this but never fails the cancellation on it.
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});