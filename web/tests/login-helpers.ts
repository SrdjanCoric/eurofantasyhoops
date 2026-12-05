import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { vi } from "vitest";

type Session = { access_token: string } | null;
type AuthListener = (event: string, session: Session) => void;

/** A stand-in for the Supabase client: each auth call succeeds unless a test makes it answer otherwise. */
export function fakeClient(session: Session = null) {
  const listeners: AuthListener[] = [];
  const auth = {
    initialize: vi.fn(async () => ({ error: null as unknown })),
    getSession: vi.fn(async () => ({ data: { session }, error: null })),
    signInWithOAuth: vi.fn(async (_: unknown) => ({ data: {}, error: null as unknown })),
    signInWithOtp: vi.fn(async (_: unknown) => ({ data: {}, error: null as unknown })),
    verifyOtp: vi.fn(async (_: unknown) => ({ data: { session: { access_token: "t" } as Session }, error: null as unknown })),
    onAuthStateChange: vi.fn((listener: AuthListener) => {
      listeners.push(listener);
      listener("INITIAL_SESSION", session);
      return { data: { subscription: { unsubscribe: vi.fn(() => listeners.splice(listeners.indexOf(listener), 1)) } } };
    }),
  };
  return { auth, emit: (event: string, next: Session) => listeners.forEach((l) => l(event, next)) };
}

export type FakeClient = ReturnType<typeof fakeClient>;

/** A refused request, as auth-js reports it: its own error class with the answer's status and code. */
export const apiError = (status: number, code?: string) => new AuthApiError(code ?? "refused", status, code);

/** A request that never reached the service, as auth-js reports it. */
export const unreachable = () => new AuthRetryableFetchError("Failed to fetch", 0);

/** A 5xx answer: auth-js reports these as retryable, not as a refusal. */
export const serverFault = () => new AuthRetryableFetchError("Internal Server Error", 500);
