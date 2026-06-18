// This file handles calling our Supabase Edge Function
// to create a Stripe Payment Intent for deposits
import { supabase } from "./supabase";

// Deposit is 30% of the service price
export function calculateDeposit(totalPrice: number): number {
  return Math.round(totalPrice * 0.3);
}

// Calls our Edge Function to create a payment intent
// Returns the clientSecret needed to show the payment sheet
export async function createPaymentIntent(
  amount: number,
  description: string,
): Promise<string> {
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

  return data.clientSecret;
}
