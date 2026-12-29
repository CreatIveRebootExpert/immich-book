"use client";
import { useEffect, useRef, useState } from "react";
import { AgentAccess, type Access } from "../AgentAccess";

/**
 * Halbtransparentes Fenster mit dem MCP-Zugang. Solange ein neues Token zu sehen ist, schließen weder Escape
 * noch ein Klick daneben: Es wird nur dieses eine Mal gezeigt.
 */
export function AgentPanel({ access, endpoint, onClose }: { access: Access[]; endpoint: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [secret, setSecret] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const leave = () => { if (!secret) onClose(); };
  // Am Fenster statt am Dialog: Nach „Zugang erstellen“ liegt der Fokus außerhalb, und `cancel` lässt sich
  // beim zweiten Escape nicht mehr aufhalten.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (!secret) onClose();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [secret, onClose]);
  return (
    <dialog ref={ref} aria-labelledby="agent-titel" onCancel={(e) => { e.preventDefault(); leave(); }} onClick={(e) => { if (e.target === ref.current) leave(); }}
      className="m-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/60 bg-panel/70 p-0 text-ink shadow-2xl backdrop-blur-xl backdrop:bg-black/20">
      <div className="p-5">
        <div className="mb-1 flex items-center">
          <h2 id="agent-titel" className="text-lg font-semibold">Zugang für Agenten (MCP)</h2>
          <button className="btn btn-icon ml-auto" onClick={onClose} aria-label="Schließen">✕</button>
        </div>
        <p className="mb-3">Damit gestaltet dein eigener Agent, zum Beispiel Claude Code, Bücher in dieser App. Ein Anthropic-Schlüssel ist dafür nicht nötig.</p>
        <AgentAccess items={access} endpoint={endpoint} onSecret={setSecret} />
      </div>
    </dialog>
  );
}
