"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/fetcher";

export function ClaudeKeyForm({ hasKey, enabled }: { hasKey: boolean; enabled: boolean }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = "/api/anthropic/key";

  async function run(method: "PUT" | "PATCH" | "DELETE", body?: object) {
    setBusy(true);
    setError("");
    try {
      await api(url, { method, body });
      setKey("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {hasKey && (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="accent-accent" checked={enabled} disabled={busy} onChange={(e) => void run("PATCH", { enabled: e.target.checked })} />
          Anordnung mit Claude im Editor anbieten
        </label>
      )}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run("PUT", { key }); }}>
        <label className="min-w-64 flex-1">
          <span className="label">{hasKey ? "Neuer Anthropic-Schlüssel" : "Anthropic-Schlüssel"}</span>
          <input className="field" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required />
        </label>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Prüfe …" : hasKey ? "Schlüssel ersetzen" : "Schlüssel hinterlegen"}</button>
        {hasKey && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void run("DELETE")}>Schlüssel löschen</button>}
      </form>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <p className="text-muted">Jeder Lauf wird über dein Anthropic-Konto abgerechnet; der Editor nennt vorher eine Schätzung. Der Schlüssel wird verschlüsselt gespeichert und nie an den Browser zurückgegeben.</p>
    </div>
  );
}
