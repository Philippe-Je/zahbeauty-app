// lib/services.ts
// ----------------------------------------------------------------------------
// Data layer for services. Every screen that needs services goes through here
// instead of scattering supabase calls around — same idea as lib/availability.ts.
//
// Clients use getActiveServices() (read-only, only active rows).
// The admin services screen uses the create/update/delete/reorder helpers,
// which will fail for non-admins because of the RLS policies in the migration.
// ----------------------------------------------------------------------------

import { supabase } from "./supabase";

// The category union — matches the CHECK constraint in the services table
// and the original Service type from constants/services.ts.
export type ServiceCategory = "braids" | "locs" | "press" | "addon";

// The shape of a service row as it lives in the database.
// snake_case fields (sort_order, is_active) mirror the SQL columns exactly.
export type ServiceRow = {
  id: string;
  name: string;
  category: ServiceCategory;
  price: number;
  description: string;
  duration: string;
  sort_order: number;
  is_active: boolean;
};

// The shape the UI actually consumes. It's the row plus a derived priceLabel,
// so the rest of the app keeps using `service.priceLabel` exactly like it did
// when SERVICES was a hardcoded constant. This keeps the client screens simple.
export type Service = ServiceRow & {
  priceLabel: string;
};

// ----------------------------------------------------------------------------
// LABEL FORMATTING
// Freedza only ever types a raw number. The label builds itself from the
// price + category: add-ons read as "+$25", everything bookable as "from $180".
// This is the single source of truth for that formatting — used by both the
// client screens (via withLabel) and the admin screen's live preview.
// ----------------------------------------------------------------------------
export function formatPriceLabel(
  price: number,
  category: ServiceCategory,
): string {
  return category === "addon" ? `+$${price}` : `from $${price}`;
}

// Attach the derived priceLabel to a raw DB row, producing a UI-ready Service.
function withLabel(row: ServiceRow): Service {
  return { ...row, priceLabel: formatPriceLabel(row.price, row.category) };
}

// ----------------------------------------------------------------------------
// READ (client-facing)
// ----------------------------------------------------------------------------

// Fetch every ACTIVE service, ordered the way Freedza arranged them.
// Used by the client Services screen and the Booking screen.
export async function getActiveServices(): Promise<Service[]> {
  const { data, error } = await supabase
    .from("services")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) throw error;
  return (data ?? []).map(withLabel);
}

// ----------------------------------------------------------------------------
// READ (admin)
// ----------------------------------------------------------------------------

// Fetch ALL services, including inactive/paused ones. Admin screen only —
// Freedza needs to see paused services so she can turn them back on.
export async function getAllServices(): Promise<Service[]> {
  const { data, error } = await supabase
    .from("services")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) throw error;
  return (data ?? []).map(withLabel);
}

// ----------------------------------------------------------------------------
// WRITE (admin only — enforced by RLS, not just the UI)
// ----------------------------------------------------------------------------

// The fields Freedza can set when creating/editing. id is the slug.
export type ServiceInput = {
  id: string;
  name: string;
  category: ServiceCategory;
  price: number;
  description: string;
  duration: string;
  is_active?: boolean;
};

// Turn a display name into a URL-safe slug for the primary key, e.g.
// "Deep Conditioning" -> "deep-conditioning". Only used when CREATING a new
// service (the id is the PK and shouldn't change afterward).
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "") // drop anything that isn't a letter/number/space/hyphen
    .replace(/\s+/g, "-") // spaces -> hyphens
    .replace(/-+/g, "-"); // collapse repeated hyphens
}

// Create a new service. We compute sort_order as "current max + 10" so the new
// row lands at the bottom of the list; Freedza can reorder afterward.
export async function createService(input: ServiceInput): Promise<Service> {
  // Find the current highest sort_order so the new service appends at the end.
  const { data: maxRow } = await supabase
    .from("services")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextSort = (maxRow?.sort_order ?? 0) + 10;

  const { data, error } = await supabase
    .from("services")
    .insert([
      {
        id: input.id,
        name: input.name,
        category: input.category,
        price: input.price,
        description: input.description,
        duration: input.duration,
        is_active: input.is_active ?? true,
        sort_order: nextSort,
      },
    ])
    .select()
    .single();

  if (error) throw error;
  return withLabel(data as ServiceRow);
}

// Update an existing service. The id (slug) is used to locate the row and is
// never changed — changing a PK would orphan old bookings that reference it.
export async function updateService(
  id: string,
  patch: Partial<Omit<ServiceInput, "id">>,
): Promise<Service> {
  const { data, error } = await supabase
    .from("services")
    .update(patch)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return withLabel(data as ServiceRow);
}

// Flip a service's active flag. Convenience wrapper over updateService for the
// OPEN/PAUSED toggle in the admin list.
export async function setServiceActive(
  id: string,
  isActive: boolean,
): Promise<Service> {
  return updateService(id, { is_active: isActive });
}

// Permanently delete a service row.
// CAUTION: prefer pausing (is_active = false) over deleting if this service has
// historical bookings — deleting the row means bookings.service_id points at a
// service that no longer exists. Booking history still shows fine because each
// booking stores its own service_name + total_price snapshot, but there's no
// service row to click through to. The admin screen warns about this.
export async function deleteService(id: string): Promise<void> {
  const { error } = await supabase.from("services").delete().eq("id", id);
  if (error) throw error;
}

// Persist a reordered list. We write each row's new sort_order (spaced by 10s)
// so subsequent inserts have room to slot between without a full renumber.
export async function reorderServices(orderedIds: string[]): Promise<void> {
  // Run the updates in parallel. Each is a tiny single-row update.
  await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("services")
        .update({ sort_order: (index + 1) * 10 })
        .eq("id", id),
    ),
  );
}
