// lib/UserContext.tsx
// UPDATED: now also exposes the account `status` (active / suspended /
// pending_deletion) alongside `role`, so the root navigator can route a
// suspended or pending-deletion user to the reactivation screen instead of
// letting them into the app.
//
// Both values come from the SAME profiles query — no extra round-trip.
// `refreshProfile` lets a screen (the reactivation screen) re-fetch after
// changing status, so the router picks up the new state immediately.

import { supabase } from "@/lib/supabase";
import { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

// Mirrors profiles.status. Kept as a string union so the router can switch on it.
export type AccountStatus = "active" | "suspended" | "pending_deletion";

type UserContextType = {
  session: Session | null;
  role: string | null;
  roleLoading: boolean;
  // Account status, null until loaded (or if signed out).
  status: AccountStatus | null;
  // When the deletion grace period ends — null unless status is
  // 'pending_deletion'. The reactivation screen shows this date.
  deletionDate: string | null;
  // Re-fetch the profile. Called after reactivating so the router immediately
  // sees status = 'active' and lets the user into the app.
  refreshProfile: () => Promise<void>;
};

const UserContext = createContext<UserContextType>({
  session: null,
  role: null,
  roleLoading: true,
  status: null,
  deletionDate: null,
  refreshProfile: async () => {},
});

export function UserProvider({
  session,
  children,
}: {
  session: Session | null;
  children: React.ReactNode;
}) {
  const [role, setRole] = useState<string | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [deletionDate, setDeletionDate] = useState<string | null>(null);

  // Fetch role + status in one query. Extracted into a callback so both the
  // session effect and refreshProfile() can call it.
  const loadProfile = useCallback(async () => {
    // Session gone (signed out) — clear everything immediately.
    if (!session?.user?.id) {
      setRole(null);
      setStatus(null);
      setDeletionDate(null);
      setRoleLoading(false);
      return;
    }

    setRoleLoading(true);

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, role, status, deletion_date")
      .eq("id", session.user.id)
      .single();

    if (error) {
      console.error("UserContext profile fetch failed:", error.message);
      // Fall back to a safe default rather than leaving the app in limbo:
      // treat as an active client so they aren't locked out by a transient
      // network error.
      setRole("client");
      setStatus("active");
      setDeletionDate(null);
      setRoleLoading(false);
      return;
    }

    setRole(data?.role ?? "client");
    // Default to 'active' if the column is somehow null (shouldn't happen —
    // the column is NOT NULL with a default — but don't lock anyone out).
    setStatus((data?.status as AccountStatus) ?? "active");
    setDeletionDate(data?.deletion_date ?? null);
    setRoleLoading(false);
  }, [session]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]); // depends on the full session object, not just user.id

  return (
    <UserContext.Provider
      value={{
        session,
        role,
        roleLoading,
        status,
        deletionDate,
        refreshProfile: loadProfile,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export const useUser = () => useContext(UserContext);
