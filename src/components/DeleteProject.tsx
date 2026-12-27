"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/fetcher";

export function DeleteProject({ id }: { id: string }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState("");
  if (!ask) return <button className="btn btn-danger" onClick={() => setAsk(true)}>Löschen</button>;
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-danger">{error}</span>}
      <button className="btn btn-danger" onClick={() => api(`/api/projects/${id}`, { method: "DELETE" }).then(() => router.refresh(), (e: Error) => setError(e.message))}>Endgültig löschen</button>
      <button className="btn" onClick={() => setAsk(false)}>Behalten</button>
    </span>
  );
}
