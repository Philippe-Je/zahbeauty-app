// lib/stripe.ts
// This file handles calling our Supabase Edge Functions for Stripe:
//  - create-payment-intent: makes a deposit PaymentIntent, returns the client
//    secret (for the payment sheet) AND the PaymentIntent id (saved on the
//    booking so the deposit can be refunded later).
//  - refund-payment: issues a full refund of a deposit by PaymentIntent id.

import { supabase } from "./supabase";

// Deposit is 30% of the service price
export function calculateDeposit(totalPrice: number): number {
  return Math.round(totalPrice * 0.3);
}

// What create-payment-intent returns to the app.
export type PaymentIntentResult = {
  clientSecret: string;
  paymentIntentId: string;
};

// Calls our Edge Function to create a payment intent.
// Returns the clientSecret (to show the payment sheet) and the paymentIntentId
// (to store on the booking for later refunds).
export async function createPaymentIntent(
  amount: number,
  description: string,
): Promise<PaymentIntentResult> {
  const { data, error } = await supabase.functions.invoke(
    "create-payment-intent",
    {
      body: {
        amount,
        currency: "usd",
        description,
      },
    },
  );

  if (error) throw new Error(error.message);
  if (!data?.clientSecret) throw new Error("No client secret returned");

  return {
    clientSecret: data.clientSecret,
    paymentIntentId: data.paymentIntentId ?? null,
  };
}

// Issues a full refund of a deposit. Best-effort: callers should not block a
// cancellation if this fails (log it instead). Returns true on success.
export async function refundDeposit(
  paymentIntentId: string | null | undefined,
): Promise<boolean> {
  // No payment intent on this booking (older booking from before we stored it,
  // or a free/zero booking) — nothing to refund.
  if (!paymentIntentId) return false;

  try {
    const { data, error } = await supabase.functions.invoke("refund-payment", {
      body: { paymentIntentId },
    });
    if (error) {
      console.error("Refund failed:", error.message);
      return false;
    }
    if ((data as any)?.error) {
      console.error("Refund failed:", (data as any).error);
      return false;
    }
    return true;
  } catch (e) {
    console.error("Refund failed (exception):", e);
    return false;
  }
}

// Returns true if the appointment is 24+ hours away from now, i.e. a client
// cancellation is within the refundable window. Handles both stored time
// formats ("15:00" 24h and "5:00 PM" 12h). If the time can't be parsed, we
// fall back to treating midnight of the appointment date as the cutoff.
export function isWithinRefundWindow(
  appointmentDate: string, // "YYYY-MM-DD"
  appointmentTime: string, // "15:00" or "5:00 PM"
): boolean {
  const start = parseAppointmentDateTime(appointmentDate, appointmentTime);
  if (!start) return false;
  const msUntil = start.getTime() - Date.now();
  return msUntil >= 24 * 60 * 60 * 1000;
}

// Combine a YYYY-MM-DD date and an HH:MM / h:MM AM-PM time into a local Date.
function parseAppointmentDateTime(
  dateStr: string,
  timeStr: string,
): Date | null {
  const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return null;

  let hour = 0;
  let min = 0;

  const t = (timeStr ?? "").trim();
  const ampm = t.match(/^(\d{1,2}):(\d{2})\s*([AaPp])\.?[Mm]\.?$/);
  const h24 = t.match(/^(\d{1,2}):(\d{2})$/);

  if (ampm) {
    hour = parseInt(ampm[1], 10) % 12;
    if (ampm[3].toLowerCase() === "p") hour += 12;
    min = parseInt(ampm[2], 10);
  } else if (h24) {
    hour = parseInt(h24[1], 10);
    min = parseInt(h24[2], 10);
  } else {
    // Unknown format — use midnight of that date.
    hour = 0;
    min = 0;
  }

  return new Date(y, m - 1, d, hour, min, 0, 0);
}