"use client";

import { useCallback, useEffect, useState } from "react";

// Admin pharmacy scope shared across admin pages. Admin pages default to
// the all-pharmacies summary ("all"); an admin may narrow a page to one
// pharmacy with the scope selector, which resets on the next page load
// rather than persisting a single-pharmacy view.

const SCOPE_EVENT = "pg-pharmacy-scope-change";

export function usePharmacyScope(): {
  pharmacyId: string;
  setPharmacyId: (value: string) => void;
} {
  const [pharmacyId, setPharmacyIdState] = useState("all");

  useEffect(() => {
    const sync = () => {
      const detail = (
        window as unknown as { __pgPharmacyScope?: string }
      ).__pgPharmacyScope;
      if (detail) setPharmacyIdState(detail);
    };
    window.addEventListener(SCOPE_EVENT, sync);
    return () => {
      window.removeEventListener(SCOPE_EVENT, sync);
    };
  }, []);

  const setPharmacyId = useCallback((value: string) => {
    (window as unknown as { __pgPharmacyScope?: string }).__pgPharmacyScope =
      value;
    setPharmacyIdState(value);
    window.dispatchEvent(new Event(SCOPE_EVENT));
  }, []);

  return { pharmacyId, setPharmacyId };
}
