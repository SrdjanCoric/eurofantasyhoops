import { act, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginCard from "@/components/LoginCard";
import { landingPath, returnAddress } from "@/lib/login";
import { fakeClient, type FakeClient } from "./login-helpers";

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase")>()),
  getSupabase: () => state.client,
}));
const left = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("@/lib/login", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login")>()),
  leavePage: (path: string) => left.to.push(path),
}));

describe("where the visitor lands: the landing table", () => {
  it.each([
    [null, "/"],
    [undefined, "/"],
    ["", "/"],
  ])("sends a missing or empty next (%s) to /", (next, landing) => {
    expect(landingPath(next)).toBe(landing);
  });

  it.each(["/projections/", "/", "/player/a-b/?tab=games#log", "/prices/?x=//y"])("keeps a path on this site: %s", (next) => {
    expect(landingPath(next)).toBe(next);
  });

  it.each([
    "https://other.site/",
    "http://eurofantasyhoops.com/",
    "//other.site",
    "//other.site/projections/",
    "/\\other.site",
    "/projections\\x",
    "\\\\other.site",
    "projections/",
    "javascript:alert(1)",
    "/\t/other.site",
    "/\n/other.site",
  ])("sends anything else to /: %j", (next) => {
    expect(landingPath(next)).toBe("/");
  });
});

describe("the address both sign-in ways come back to", () => {
  it("is /login/ on the site the visitor started from, carrying next", () => {
    expect(returnAddress("http://localhost:3000", "/projections/")).toBe("http://localhost:3000/login/?next=%2Fprojections%2F");
    expect(returnAddress("https://eurofantasyhoops.com", null)).toBe("https://eurofantasyhoops.com/login/?next=%2F");
  });

  it("carries only a safe next", () => {
    expect(returnAddress("https://eurofantasyhoops.com", "//other.site")).toBe("https://eurofantasyhoops.com/login/?next=%2F");
  });
});

describe("next is carried through both sign-in ways", () => {
  let client: FakeClient;
  beforeEach(() => {
    client = fakeClient();
    state.client = Promise.resolve(client);
    left.to = [];
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  const open = async (address: string) => {
    window.history.replaceState(null, "", address);
    render(createElement(LoginCard, { configured: true }));
    await act(async () => {});
  };

  it("sends the Google trip back to /login/ with next", async () => {
    await open("/login/?next=/projections/");
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await act(async () => {});
    expect(client.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: "http://localhost:3000/login/?next=%2Fprojections%2F" },
    });
  });

  it("sends the emailed link back to /login/ with next", async () => {
    await open("/login/?next=/projections/");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    await act(async () => {});
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({
      email: "fan@example.com",
      options: { emailRedirectTo: "http://localhost:3000/login/?next=%2Fprojections%2F" },
    });
  });

  it("lands on next after the code from the email", async () => {
    await open("/login/?next=/projections/");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in with code" }));
    await act(async () => {});
    expect(left.to).toEqual(["/projections/"]);
  });

  it("never carries an unsafe next through either way", async () => {
    await open("/login/?next=https://other.site/");
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    await act(async () => {});
    const google = client.auth.signInWithOAuth.mock.calls[0][0] as { options: { redirectTo: string } };
    const email = client.auth.signInWithOtp.mock.calls[0][0] as { options: { emailRedirectTo: string } };
    expect(google.options.redirectTo).toBe("http://localhost:3000/login/?next=%2F");
    expect(email.options.emailRedirectTo).toBe("http://localhost:3000/login/?next=%2F");
  });
});
