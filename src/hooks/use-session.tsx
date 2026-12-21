import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getGuestToken, setGuestToken } from "@/lib/twiggy/api";

export type SessionStatus = "loading" | "signed_out" | "guest" | "user";

interface GuestInput {
  diet: string;
  allergens: string[];
  city: string;
  budget: number | null;
}

interface SessionValue {
  status: SessionStatus;
  email: string | null;
  startGuest: (input: GuestInput) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) {
        setEmail(data.session.user.email ?? null);
        setStatus("user");
      } else {
        setStatus(getGuestToken() ? "guest" : "signed_out");
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (session) {
        // An account replaces any guest session on this device.
        setGuestToken(null);
        setEmail(session.user.email ?? null);
        setStatus("user");
        void queryClient.invalidateQueries();
      } else {
        setEmail(null);
        setStatus(getGuestToken() ? "guest" : "signed_out");
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  const startGuest = useCallback(
    async (input: GuestInput) => {
      const response = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await response.json().catch(() => null)) as { token?: string; error?: { message?: string } } | null;
      if (!response.ok || !body?.token) throw new Error(body?.error?.message ?? "Could not start a guest session. Please try again.");
      setGuestToken(body.token);
      queryClient.clear();
      setStatus("guest");
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    setGuestToken(null);
    await supabase.auth.signOut();
    setEmail(null);
    setStatus("signed_out");
  }, [queryClient]);

  const value = useMemo(() => ({ status, email, startGuest, signOut }), [status, email, startGuest, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
