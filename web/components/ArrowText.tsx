/**
 * A link's words that end in "→" (or start with "←"), with the arrow in its own span (.arw), so a
 * mouse over the link can nudge it. The text reads exactly as given.
 */
export default function ArrowText({ text }: { text: string }) {
  const end = /^([\s\S]*?)(\s*)→$/.exec(text);
  if (end)
    return (
      <>
        {end[1]}
        {end[2]}
        <span className="arw">→</span>
      </>
    );
  const start = /^←(\s*)([\s\S]*)$/.exec(text);
  if (start)
    return (
      <>
        <span className="arw l">←</span>
        {start[1]}
        {start[2]}
      </>
    );
  return <>{text}</>;
}
