import { Fragment, type ReactNode } from "react";

/**
 * A text cut at its placeholders (`textParts` in lib/text) as page content: the pieces in order,
 * so a marked-up name ("Follow <b>@EFHoops</b> on X") stands where the language puts it.
 */
export default function TextParts({ parts }: { parts: ReactNode[] }) {
  return parts.map((part, i) => <Fragment key={i}>{part}</Fragment>);
}
