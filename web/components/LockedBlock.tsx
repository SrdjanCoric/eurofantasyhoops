import { lockMessage, loginHref, SIGNED_OUT, tagText, type BlockAccess, type LockLevel, type Visitor } from "@/lib/access";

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
}: LockProps & { backdrop: Backdrop; visitor?: Visitor; standalone?: boolean }) {
  const message = lockMessage(access, visitor);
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
    <div className="locked" data-access={standalone ? access.level : undefined}>
      <div className="content" aria-hidden="true" inert>
        {standalone ? <div className="card flush">{table}</div> : table}
      </div>
      <div className="lockmsg">
        <div className="lockbox">
          <h3>{message.heading}</h3>
          <p>{message.line}</p>
          {message.signIn && (
            <a className="btn" href={loginHref(path)}>
              Sign in
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
