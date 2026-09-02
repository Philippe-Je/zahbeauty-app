// lib/BusinessContext.tsx
// ----------------------------------------------------------------------------
// Loads the editable business info once and shares it across the app, so every
// screen that shows the address / phone / hours / socials reads from a single
// source instead of the hardcoded constant. When Freedza saves an edit in the
// admin screen, calling refresh() (or the admin screen updating via
// setBusiness) makes every consumer re-render with the new value.
//
// Until the first fetch resolves, `business` is the baked-in default constant,
// so nothing ever renders blank. `loading` is exposed for anything that wants
// to show a spinner, but most screens can just read `business` and ignore it.
//
// ----------------------------------------------------------------------------

import {
    DEFAULT_BUSINESS_INFO,
    getBusinessSettings,
    type BusinessSettings,
} from "@/lib/settings";
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
} from "react";

type BusinessContextType = {
  // Always populated: default constant first, then the DB row once loaded.
  business: BusinessSettings;
  // True during the initial fetch. Optional for consumers to use.
  loading: boolean;
  // Re-fetch from the DB (e.g. after an admin edit, or on pull-to-refresh).
  refresh: () => Promise<void>;
  // Set the shared value directly. The admin edit screen calls this after a
  // successful save so the change shows instantly without a round-trip.
  setBusiness: (next: BusinessSettings) => void;
};

const BusinessContext = createContext<BusinessContextType>({
  business: DEFAULT_BUSINESS_INFO,
  loading: true,
  refresh: async () => {},
  setBusiness: () => {},
});

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const [business, setBusiness] = useState<BusinessSettings>(
    DEFAULT_BUSINESS_INFO,
  );
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const settings = await getBusinessSettings();
      setBusiness(settings);
    } catch {
      // getBusinessSettings already falls back internally, so this is belt +
      // suspenders — keep whatever we had rather than crashing.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <BusinessContext.Provider
      value={{ business, loading, refresh, setBusiness }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export const useBusiness = () => useContext(BusinessContext);
