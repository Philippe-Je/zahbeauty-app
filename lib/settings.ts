// lib/settings.ts
// ----------------------------------------------------------------------------
// Data layer for the studio's editable business info (address, phone, email,
// social handles, name, stylist). Backed by the single-row `business_settings`
// table.
//
// NOTE: "hours" is intentionally NOT here. The Profile hours row is derived
// live from the recurring availability schedule (lib/availability.ts ->
// summarizeSchedule), so there's no separate hours string to keep in sync.
//
// This replaces the hardcoded BUSINESS_INFO constant as the source of truth.
// The constant still exists in constants/services.ts as a compile-time
// fallback (see DEFAULT_BUSINESS_INFO below), so the UI always has something
// to render before the DB fetch resolves and even if the network fails.
//
// Reads go through getBusinessSettings(); admin writes go through
// updateBusinessSettings(). Consumers should generally use the BusinessContext
// (lib/BusinessContext.tsx) rather than calling these directly, so the value
// is fetched once and shared.
// ----------------------------------------------------------------------------

import { BUSINESS_INFO } from "@/constants/services";
import { supabase } from "@/lib/supabase";

// The editable shape. Matches the columns on business_settings. Note there is
// no `hours` -- that's derived from availability, not stored here.
export type BusinessSettings = {
  name: string;
  stylist: string;
  location: string;
  phone: string;
  email: string;
  instagram: string;
  tiktok: string;
  pinterest: string;
};

// The fixed single-row id (see the CHECK constraint in the migration).
const ROW_ID = "main";

// Compile-time fallback, derived from the existing constant. Used until the
// DB row loads, and if the fetch errors.
export const DEFAULT_BUSINESS_INFO: BusinessSettings = {
  name: BUSINESS_INFO.name,
  stylist: BUSINESS_INFO.stylist,
  location: BUSINESS_INFO.location,
  phone: BUSINESS_INFO.phone,
  email: BUSINESS_INFO.email,
  instagram: BUSINESS_INFO.instagram,
  tiktok: BUSINESS_INFO.tiktok,
  pinterest: BUSINESS_INFO.pinterest,
};

// The columns we read/write, in one place so get and update can't drift.
const COLUMNS =
  "name, stylist, location, phone, email, instagram, tiktok, pinterest";

// Read the single settings row. Returns the DB values, or the fallback
// constant if the row is missing or the query fails (never throws -- the app
// should degrade gracefully to the baked-in defaults, not crash).
export async function getBusinessSettings(): Promise<BusinessSettings> {
  const { data, error } = await supabase
    .from("business_settings")
    .select(COLUMNS)
    .eq("id", ROW_ID)
    .single();

  if (error || !data) {
    return DEFAULT_BUSINESS_INFO;
  }

  // Coalesce any null/missing field to the default so consumers never get
  // undefined for a field they expect to be a string.
  return {
    name: data.name ?? DEFAULT_BUSINESS_INFO.name,
    stylist: data.stylist ?? DEFAULT_BUSINESS_INFO.stylist,
    location: data.location ?? DEFAULT_BUSINESS_INFO.location,
    phone: data.phone ?? DEFAULT_BUSINESS_INFO.phone,
    email: data.email ?? DEFAULT_BUSINESS_INFO.email,
    instagram: data.instagram ?? DEFAULT_BUSINESS_INFO.instagram,
    tiktok: data.tiktok ?? DEFAULT_BUSINESS_INFO.tiktok,
    pinterest: data.pinterest ?? DEFAULT_BUSINESS_INFO.pinterest,
  };
}

// Update the settings row (admin only -- enforced by RLS, so a non-admin call
// will fail at the database regardless of client-side checks). Returns the
// saved values on success. Throws on error so the caller can surface it.
export async function updateBusinessSettings(
  updates: Partial<BusinessSettings>,
): Promise<BusinessSettings> {
  const { data, error } = await supabase
    .from("business_settings")
    .update(updates)
    .eq("id", ROW_ID)
    .select(COLUMNS)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return {
    name: data.name ?? DEFAULT_BUSINESS_INFO.name,
    stylist: data.stylist ?? DEFAULT_BUSINESS_INFO.stylist,
    location: data.location ?? DEFAULT_BUSINESS_INFO.location,
    phone: data.phone ?? DEFAULT_BUSINESS_INFO.phone,
    email: data.email ?? DEFAULT_BUSINESS_INFO.email,
    instagram: data.instagram ?? DEFAULT_BUSINESS_INFO.instagram,
    tiktok: data.tiktok ?? DEFAULT_BUSINESS_INFO.tiktok,
    pinterest: data.pinterest ?? DEFAULT_BUSINESS_INFO.pinterest,
  };
}