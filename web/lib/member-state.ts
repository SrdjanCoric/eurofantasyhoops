// What a locked block shows in the browser. Kept apart from the hook that works it out
// (lib/member-file.ts) so pages built on the server can name it without importing React's hooks.

/** What a locked block shows, from the visitor's session and plan and the function's answer. */
export type MemberState =
  | { kind: "signed-out" }
  | { kind: "loading" }
  | { kind: "not-in-plan" }
  | { kind: "ended" }
  | { kind: "empty" }
  | { kind: "failed" }
  | { kind: "ready"; data: unknown };

/** A block's state and the "Try again" button's action. */
export type MemberView = { state: MemberState; retry: () => void };

/** The built page's view: the lock a signed-out visitor sees. */
export const SIGNED_OUT_VIEW: MemberView = { state: { kind: "signed-out" }, retry: () => {} };
