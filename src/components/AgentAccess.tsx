"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/fetcher";

export type Access = { id: string; name: string; canWrite: boolean; expired: boolean; expires: string; lastUsed: string | null };
const DAYS = [[30, "30 Tage"], [90, "90 Tage"], [365, "1 Jahr"]] as const;

/** `onSecret` meldet, ob gerade ein Token im Klartext zu sehen ist. */
export function AgentAccess({ items, endpoint, onSecret }: { items: Access[]; endpoint: string; onSecret?: (shown: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [canWrite, setCanWrite] = useState(true);
  const [days, setDays] = useState(90);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => onSecret?.(!!token), [token, onSecret]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const create = () => run(async () => {
    setToken((await api<{ token: string }>("/api/tokens", { body: { name, canWrite, days } })).token);
    setName("");
  });
  return (
    <div className="space-y-4">
      {items.length > 0 && (
        <ul className="divide-y divide-line" data-testid="access-list">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2">
              <span>
                {i.name} <span className="text-muted">{i.canWrite ? "lesen und ändern" : "nur lesen"}</span>
                <span className={`block text-xs ${i.expired ? "text-danger" : "text-muted"}`}>{i.expired ? "Abgelaufen am" : "Gültig bis"} {i.expires}, {i.lastUsed ? `zuletzt benutzt am ${i.lastUsed}` : "noch nicht benutzt"}</span>
              </span>
              <button className="btn btn-danger ml-auto" disabled={busy} aria-label={`${i.name} widerrufen`} onClick={() => void run(() => api(`/api/tokens/${i.id}`, { method: "DELETE" }))}>Widerrufen</button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <label className="min-w-40 flex-1"><span className="label">Name des Zugangs</span><input className="field" required maxLength={60} placeholder="Zum Beispiel: Claude Code" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label><span className="label">Rechte</span><select className="field" value={canWrite ? "write" : "read"} onChange={(e) => setCanWrite(e.target.value === "write")}><option value="write">Lesen und ändern</option><option value="read">Nur lesen</option></select></label>
        <label><span className="label">Gültigkeit</span><select className="field" value={days} onChange={(e) => setDays(Number(e.target.value))}>{DAYS.map(([d, label]) => <option key={d} value={d}>{label}</option>)}</select></label>
        <button className="btn btn-primary" disabled={busy}>Zugang erstellen</button>
      </form>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {token && (
        <div className="space-y-2 rounded-md border border-line p-3" role="status">
          <p><b>Nur jetzt sichtbar.</b> Für Claude Code im Terminal ausführen:</p>
          <code className="block select-all break-all rounded bg-paper p-2 text-xs" data-testid="access-command">{`claude mcp add --transport http fotobuch ${endpoint} --header "Authorization: Bearer ${token}"`}</code>
          <p className="text-muted">Andere Agenten brauchen die Adresse <b>{endpoint}</b> und das Token als „Authorization: Bearer …“.</p>
          <button type="button" className="btn" onClick={() => setToken("")}>Ausblenden</button>
        </div>
      )}
      <p className="text-muted">Ein Agent sieht nur deine Bücher und Alben. Was er liest, geht an den Anbieter seines Modells: Titel, Zeiten, Orte, Beschreibungen und Schlagworte immer, Bilder und Personennamen erst, wenn du sie im Editor unter „Freigaben“ für ein Buch erlaubst. Gesperrte Seiten kann er nicht ändern.</p>
    </div>
  );
}
