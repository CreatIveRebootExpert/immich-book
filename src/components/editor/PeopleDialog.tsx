"use client";
import { useEffect, useState } from "react";
import { pageLabel } from "@/lib/book/cover";
import type { Asset } from "@/lib/book/types";
import { preflight } from "@/lib/export/preflight";
import { api } from "@/lib/fetcher";
import { PeoplePicker } from "../PeoplePicker";
import { loadAssets } from "./assets";
import { currentBook, useEditor } from "./store";
import { Dialog } from "./ui";

export function PeopleDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const print = useEditor((s) => s.doc.print);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [error, setError] = useState("");
  const base = `/api/projects/${project.id}`;

  useEffect(() => {
    loadAssets({ measure: false }).then((r) => setAssets(r.assets), (e: Error) => setError(e.message));
  }, [base]);

  async function block(blockedPeople: string[]) {
    setError("");
    try {
      await api(base, { method: "PATCH", body: { blockedPeople } });
      useEditor.setState((s) => ({ project: { ...s.project, blockedPeople } }));
      await loadAssets({ measure: false });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const visible = assets ? [...new Set(preflight(currentBook(), () => null).flatMap((i) => (i.code === "blocked" && i.page !== null ? [i.page] : [])))] : [];
  return (
    <Dialog title="Gesperrte Personen" onClose={onClose} wide>
      <div className="space-y-3">
        {!assets && !error && <p role="status" className="text-muted">Fotos und Gesichter werden gelesen …</p>}
        {assets && <PeoplePicker assets={assets} blocked={project.blockedPeople} onChange={(ids) => void block(ids)} />}
        {visible.length > 0 && <p role="alert" className="text-warn">Noch zu sehen auf: {visible.map((i) => pageLabel(print, i)).join(", ")}. „Anordnen“ verteilt das Buch neu.</p>}
        {error && <p role="alert" className="text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
