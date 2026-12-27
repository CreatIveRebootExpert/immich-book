"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/lib/fetcher";

export function Uploads({ kind, items }: { kind: "icc" | "fonts"; items: { id: string; label: string }[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
      if (input.current) input.current.value = "";
    }
  }
  const upload = (file: File) => {
    const body = new FormData();
    body.set("file", file);
    return run(() => api(`/api/${kind}`, { method: "POST", body }));
  };

  return (
    <div>
      {items.length > 0 && (
        <ul className="mb-3 divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex items-center py-1.5">
              {i.label}
              <button className="btn btn-danger ml-auto" disabled={busy} onClick={() => run(() => api(`/api/${kind}/${i.id}`, { method: "DELETE" }))}>Entfernen</button>
            </li>
          ))}
        </ul>
      )}
      <label className="btn">
        {busy ? "Lade …" : "Datei hochladen"}
        <input ref={input} type="file" className="sr-only" disabled={busy} accept={kind === "icc" ? ".icc,.icm" : ".ttf,.otf"} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
      </label>
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
    </div>
  );
}
