"use client";
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

// three.js braucht den Browser und soll die übrigen Seiten nicht schwerer machen.
const Preview = dynamic(() => import("./Preview"), { ssr: false, loading: () => <p className="p-6 text-muted">Buch wird aufgeschlagen …</p> });
export function PreviewLoader(props: ComponentProps<typeof Preview>) {
  return <Preview {...props} />;
}
