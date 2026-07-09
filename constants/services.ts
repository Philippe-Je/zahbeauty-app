// constants/services.ts
// ----------------------------------------------------------------------------
// Services themselves now live in the Supabase `services` table and are read
// through lib/services.ts (getActiveServices / getAllServices). The old
// hardcoded SERVICES array and the Service type have moved there.
//
// This file keeps only BUSINESS_INFO, which is static studio info used around
// the app (home screen, profile, contact links).
//
// If anything still imports { Service } from "@/constants/services", update it
// to import from "@/lib/services" instead. If anything imports { SERVICES } or
// { FEATURED_SERVICES } from here, switch it to getActiveServices() from
// "@/lib/services".
// ----------------------------------------------------------------------------

export const BUSINESS_INFO = {
  name: "ZahBeauty",
  stylist: "Freedza Vilfranc",
  location: "Babylon, Long Island, NY",
  phone: "347-339-3046",
  email: "zahbeauty3@gmail.com",
  hours: "Wed–Sat, 9am–10pm",
  instagram: "Zah_Beauty",
  tiktok: "",
  pinterest: "",
};
