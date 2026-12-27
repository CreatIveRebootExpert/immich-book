"use client";
import dynamic from "next/dynamic";
import type { InitProps } from "./store";

// Der Editor-Zustand lebt modulweit und darf daher nur im Browser entstehen, nie im gemeinsam genutzten Serverprozess.
const Editor = dynamic(() => import("./Editor").then((m) => m.Editor), { ssr: false, loading: () => <p className="p-8 text-muted">Editor wird geladen …</p> });
export const EditorLoader = (p: InitProps) => <Editor {...p} />;
