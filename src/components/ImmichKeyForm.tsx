"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/fetcher";

export function ImmichKeyForm({ connectedAs, serverUrl }: { connectedAs: string | null; serverUrl: string }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setKey("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!serverUrl) return <p className="text-danger">Auf dem Server ist keine IMMICH_URL gesetzt.</p>;
  return (
    <div className="space-y-3">
      <p>
        {connectedAs ? <>Verbunden mit <b>{serverUrl}</b> als <b>{connectedAs}</b>.</> : <>Noch nicht mit <b>{serverUrl}</b> verbunden.</>}
      </p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => api("/api/immich/key", { method: "PUT", body: { key } })); }}>
        <label className="min-w-64 flex-1">
          <span className="label">{connectedAs ? "Neuer API-Key" : "API-Key"}</span>
          <input className="field" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required />
        </label>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Prüfe …" : "Prüfen und speichern"}</button>
        {connectedAs && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => run(() => api("/api/immich/key", { method: "DELETE" }))}>Trennen</button>}
      </form>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <p className="text-muted">
        In Immich unter Kontoeinstellungen › API-Schlüssel anlegen. Nötige Rechte: user.read, album.read, asset.read, asset.view, asset.download, face.read, person.read.
        Der Key wird verschlüsselt gespeichert und nie an den Browser zurückgegeben.
      </p>
    </div>
  );
}
