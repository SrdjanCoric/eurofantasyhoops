import type { Metadata } from "next";
import RoundPreview, { previewMetadata } from "@/components/RoundPreviewRoute";

export async function generateMetadata(): Promise<Metadata> {
  return previewMetadata();
}

/** /round-preview/: the latest round preview; its canonical address is /round/<n>/. */
export default function RoundPreviewRoute() {
  return <RoundPreview path="/round-preview/" />;
}
