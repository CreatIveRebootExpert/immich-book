"use client";
import { useState } from "react";
import { reformat } from "@/lib/book/cover";
import { coverPages } from "@/lib/book/geometry";
import { printSchema } from "@/lib/book/schema";
import { PrintForm } from "../PrintForm";
import { change, makeId, useEditor } from "./store";
import { Dialog } from "./ui";

export function PrintDialog({ onClose, onCheck }: { onClose: () => void; onCheck: () => void }) {
  const doc = useEditor((s) => s.doc);
  const icc = useEditor((s) => s.icc);
  const [print, setPrint] = useState(doc.print);
  const valid = printSchema.safeParse(print).success;
  const inside = doc.pages.length - coverPages(doc.print);
  const missing = (print.pageMultiple - (inside % print.pageMultiple)) % print.pageMultiple;
  const resized = print.width !== doc.print.width || print.height !== doc.print.height;
  function apply() {
    change((d) => {
      Object.assign(d, reformat(doc, print, makeId));
    });
    onCheck();
  }
  return (
    <Dialog title="Druckeinstellungen" onClose={onClose}>
      <PrintForm value={print} onChange={setPrint} icc={icc} />
      {resized && <p className="mt-4 text-muted">Alle Inhalte werden gleichmäßig auf das neue Format skaliert.</p>}
      {!!print.cover && !doc.print.cover && <p className="mt-4 text-muted">Die erste und die letzte Seite werden zum Umschlag. Vorn und hinten kommt je eine leere Innenseite hinzu, damit die Doppelseiten zusammenbleiben.</p>}
      {!print.cover && !!doc.print.cover && <p className="mt-4 text-muted">Titel und Rückseite werden wieder zur ersten und letzten Seite des Buchs.</p>}
      {missing > 0 && <p className="mt-4 text-muted">Am Ende kommen {missing} leere Seiten hinzu.</p>}
      <div className="mt-5 flex gap-2">
        <button className="btn btn-primary" disabled={!valid} onClick={apply}>Übernehmen und prüfen</button>
        <button className="btn" onClick={onClose}>Abbrechen</button>
      </div>
    </Dialog>
  );
}
