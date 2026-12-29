"use client";
import { useState } from "react";
import { api } from "@/lib/fetcher";
import { useEditor, type Project } from "./store";
import { Dialog } from "./ui";

type Releases = Partial<Pick<Project, "aiAllowImages" | "aiAllowNames">>;
/** Freigaben gelten je Buch und gleichermaßen für die Anordnung mit Claude und für Agenten. */
export function ReleaseBoxes({ images = true }: { images?: boolean }) {
  const project = useEditor((s) => s.project);
  const [error, setError] = useState("");
  async function allow(o: Releases) {
    setError("");
    await api(`/api/projects/${project.id}`, { method: "PATCH", body: o }).then(() => useEditor.setState((s) => ({ project: { ...s.project, ...o } })), (e: Error) => setError(e.message));
  }
  return (
    <>
      <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={project.aiAllowNames} onChange={(e) => void allow({ aiAllowNames: e.target.checked })} /><span>Personennamen mitsenden. Sonst werden die in Immich bekannten Namen auch aus Texten entfernt.</span></label>
      {images && <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={project.aiAllowImages} onChange={(e) => void allow({ aiAllowImages: e.target.checked })} /><span>Fotos mitsenden, verkleinert und ohne EXIF.</span></label>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </>
  );
}

export function ReleasesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Freigaben" onClose={onClose}>
      <div className="space-y-3">
        <p>Was darf dieses Buch an KI-Dienste weitergeben? Das gilt für Agenten mit einem Zugang aus deinen Einstellungen und für die Anordnung mit Claude.</p>
        <ReleaseBoxes />
        <p className="text-muted">Titel, Texte, Zeiten, Orte, Beschreibungen, Schlagworte, Bewertungen und die Zahl der Gesichter sind für sie immer lesbar. Mit der Bildfreigabe sieht ein Agent auch ganze Buchseiten.</p>
      </div>
    </Dialog>
  );
}
