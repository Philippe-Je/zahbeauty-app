import { supabase } from "@/lib/supabase";
import { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";

type UserContextType = {
  session: Session | null;
  role: string | null;
  roleLoading: boolean;
};

const UserContext = createContext<UserContextType>({
  session: null,
  role: null,
  roleLoading: true,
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

  useEffect(() => {
    // Session gone (signed out) — clear role immediately
    if (!session) {
      setRole(null);
      setRoleLoading(false);
      return;
    }

    if (!session.user.id) {
      setRole(null);
      setRoleLoading(false);
      return;
    }

    setRoleLoading(true);
    supabase
      .from("profiles")
      .select("id, full_name, role")
      .eq("id", session.user.id)
      .single()
      .then(({ data, error }) => {
        console.log(
          "UserContext profile fetch:",
          JSON.stringify(data),
          error?.message,
        );
        setRole(data?.role ?? "client");
        setRoleLoading(false);
      });
  }, [session]); // depend on full session object, not just user.id

  return (
    <UserContext.Provider value={{ session, role, roleLoading }}>
      {children}
    </UserContext.Provider>
  );
}

export const useUser = () => useContext(UserContext);
