"use client";
import { useState } from "react";
import { rescalePage, rescaleStyle } from "@/lib/book/geometry";
import { printSchema } from "@/lib/book/schema";
import { emptyPage } from "@/lib/book/presets";
import { PrintForm } from "../PrintForm";
import { change, makeId, useEditor } from "./store";
import { Dialog } from "./ui";

export function PrintDialog({ onClose, onCheck }: { onClose: () => void; onCheck: () => void }) {
  const doc = useEditor((s) => s.doc);
  const icc = useEditor((s) => s.icc);
  const [print, setPrint] = useState(doc.print);
  const valid = printSchema.safeParse(print).success;
  const missing = (print.pageMultiple - (doc.pages.length % print.pageMultiple)) % print.pageMultiple;
  const resized = print.width !== doc.print.width || print.height !== doc.print.height;
  function apply() {
    change((d) => {
      d.pages = doc.pages.map((p) => rescalePage(p, doc.print, print));
      for (let i = 0; i < missing; i++) d.pages.push(emptyPage(makeId()));
      d.style = rescaleStyle(doc.style, doc.print, print);
      d.print = print;
    });
    onCheck();
  }
  return (
    <Dialog title="Druckeinstellungen" onClose={onClose}>
      <PrintForm value={print} onChange={setPrint} icc={icc} />
      {resized && <p className="mt-4 text-muted">Alle Inhalte werden gleichmäßig auf das neue Format skaliert.</p>}
      {missing > 0 && <p className="mt-4 text-muted">Am Ende kommen {missing} leere Seiten hinzu.</p>}
      <div className="mt-5 flex gap-2">
        <button className="btn btn-primary" disabled={!valid} onClick={apply}>Übernehmen und prüfen</button>
        <button className="btn" onClick={onClose}>Abbrechen</button>
      </div>
    </Dialog>
  );
}
