import type { ReactNode } from "react";
import { lockMessage, loginHref, SIGNED_OUT, tagText, type BlockAccess, type LockLevel, type LockMessage, type Visitor } from "@/lib/access";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { t } from "@/lib/text";

/**
 * What the blurred backdrop shows: the block's column headings, null where a heading would carry a
 * number. It is fixed, never the block's data, so it holds no digit, no name and no club.
 */
export type Backdrop = { headings: (string | null)[] };

/** Where a locked block sits and who is looking: the page's path is where sign-in sends him back. */
export type LockProps = { access: BlockAccess; path: string };

const ROWS = 6;

const bar = <i className="lk-bar" />;

/** The small "Login" (or "Paid") tag beside a locked block's heading. */
export function AccessTag({ level }: { level: LockLevel }) {
  return <span className="tag-small">{tagText(level)}</span>;
}

/** A space and the access tag of a locked block; nothing for a block open to everyone (no `lock`). */
export function LockTag({ lock }: { lock?: LockProps }) {
  if (!lock) return null;
  return (
    <>
      {" "}
      <AccessTag level={lock.access.level} />
    </>
  );
}

/**
 * A block the visitor may not see, as the mock-up's `.locked` blocks draw it: a blurred, dimmed
 * placeholder behind a centred box that says why and, for a signed-out visitor, links to sign-in.
 * A `standalone` block stands for a whole page body: it is the block's outer element, so it carries
 * the access marker, and its backdrop sits in a card of its own. Otherwise the card around it does both.
 */
export default function LockedBlock({
  access,
  path,
  backdrop,
  visitor = SIGNED_OUT,
  standalone = false,
  message = lockMessage(access, visitor),
}: LockProps & { backdrop: Backdrop; visitor?: Visitor; standalone?: boolean; message?: LockMessage }) {
  return (
    <Frame access={access} backdrop={backdrop} standalone={standalone}>
      <h3>{message.heading}</h3>
      <p>{message.line}</p>
      {message.signIn && (
        <a className="btn" href={loginHref(path)}>
          Sign in
        </a>
      )}
    </Frame>
  );
}

/** The frame of a locked block: the placeholder backdrop, blurred unless `wait`, under a centred box holding `children`. */
function Frame({
  access,
  backdrop,
  standalone,
  wait = false,
  busy = false,
  children,
}: {
  access: BlockAccess;
  backdrop: Backdrop;
  standalone: boolean;
  wait?: boolean;
  busy?: boolean;
  children: ReactNode;
}) {
  const headings = backdrop.headings.map((h) => (h === null || /\d/.test(h) ? null : h));
  const table = (
    <table className="dt plain lk-fake">
      <thead>
        <tr>
          {headings.map((h, i) => (
            <th key={i}>{h ?? bar}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: ROWS }, (_, r) => (
          <tr key={r}>
            {headings.map((_, i) => (
              <td key={i}>{bar}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <div className={wait ? "locked wait" : "locked"} data-access={standalone ? access.level : undefined} aria-busy={busy || undefined}>
      <div className="content" aria-hidden="true" inert>
        {standalone ? <div className="card flush">{table}</div> : table}
      </div>
      <div className="lockmsg">
        <div className="lockbox">{children}</div>
      </div>
    </div>
  );
}

export const LOADING = t("common.loading");
export const NO_DATA = t("common.noData");
export const loadFailed = (label: string) => `Couldn't load ${label}.`;

/** The lock box of a visitor whose session ran out and could not be refreshed. */
export function sessionEnded({ label }: BlockAccess): LockMessage {
  return { heading: "Your session has ended", line: `Sign in again to see ${label}.`, signIn: true };
}

/** The words a folded phone section shows for a block without its numbers. */
export function memberSummary(access: BlockAccess, { state }: MemberView): string {
  switch (state.kind) {
    case "loading":
      return LOADING;
    case "failed":
      return loadFailed(access.label);
    case "empty":
      return NO_DATA;
    case "ended":
      return sessionEnded(access).heading;
    case "not-in-plan":
      return lockMessage(access, { signedIn: true, plan: null }).heading;
    default:
      return lockMessage(access, SIGNED_OUT).heading;
  }
}

/**
 * A locked block without its numbers, as `view` says: the lock for a signed-out visitor, a plan
 * that does not reach the level or an ended session; "Loading…" on an unblurred backdrop while the
 * plan is read or the file fetched; the block's `empty` state (or "No data for this yet.") when
 * the file is not in this build; and "Couldn't load" with a "Try again" button otherwise.
 */
export function MemberLock({
  view = SIGNED_OUT_VIEW,
  empty,
  ...props
}: LockProps & { backdrop: Backdrop; standalone?: boolean; view?: MemberView; empty?: ReactNode }) {
  const { access, backdrop, standalone = false } = props;
  switch (view.state.kind) {
    case "not-in-plan":
      return <LockedBlock {...props} visitor={{ signedIn: true, plan: null }} />;
    case "ended":
      return <LockedBlock {...props} message={sessionEnded(access)} />;
    case "loading":
      return (
        <Frame access={access} backdrop={backdrop} standalone={standalone} wait busy>
          <p role="status">{LOADING}</p>
        </Frame>
      );
    case "empty":
      return empty ? (
        <div data-access={standalone ? access.level : undefined}>{empty}</div>
      ) : (
        <Frame access={access} backdrop={backdrop} standalone={standalone} wait>
          <p>{NO_DATA}</p>
        </Frame>
      );
    case "failed":
      return (
        <Frame access={access} backdrop={backdrop} standalone={standalone} wait>
          <p role="alert">{loadFailed(access.label)}</p>
          <button type="button" className="btn" onClick={view.retry}>
            Try again
          </button>
        </Frame>
      );
    default:
      return <LockedBlock {...props} />;
  }
}
