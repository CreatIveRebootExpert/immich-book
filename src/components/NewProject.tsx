"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DEFAULT_PRINT } from "@/lib/book/presets";
import { api } from "@/lib/fetcher";
import type { Album } from "@/lib/immich/types";
import { Num } from "./editor/ui";
import { PrintForm, printErrors } from "./PrintForm";
import { imageUrl } from "./render/PageLayer";

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("de-DE") : "");

export function NewProject({ icc }: { icc: { id: string; name: string }[] }) {
  const router = useRouter();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [filter, setFilter] = useState("");
  const [album, setAlbum] = useState<Album | null>(null);
  const [title, setTitle] = useState("");
  const [pages, setPages] = useState(24);
  const [print, setPrint] = useState(DEFAULT_PRINT);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ albums: Album[] }>("/api/albums").then((r) => setAlbums(r.albums), (e: Error) => setError(e.message));
  }, []);

  const badCount = pages % print.pageMultiple !== 0;
  const invalid = Object.keys(printErrors(print)).length > 0 || badCount;
  async function create() {
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/api/projects", { body: { title: title.trim() || album!.name, albumId: album!.id, pageCount: pages, print } });
      router.push(`/projects/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const shown = (albums ?? []).filter((a) => a.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_26rem]">
      <section className="card p-5">
        <div className="mb-3 flex items-center gap-3">
          <h2 className="text-lg font-semibold">Album</h2>
          <input className="field ml-auto max-w-56" placeholder="Album suchen" aria-label="Album suchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {!albums && !error && <p className="text-muted">Alben werden geladen …</p>}
        {albums && !shown.length && <p className="text-muted">Kein passendes Album gefunden.</p>}
        <ul className="grid max-h-[65vh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3">
          {shown.map((a) => (
            <li key={a.id}>
              <button className={`w-full cursor-pointer overflow-hidden rounded-lg border text-left ${album?.id === a.id ? "border-accent ring-2 ring-accent" : "border-line"}`} aria-pressed={album?.id === a.id} onClick={() => { setAlbum(a); if (!title || title === album?.name) setTitle(a.name); }}>
                <span className="relative block aspect-[4/3] bg-paper">{a.coverId && <Image src={imageUrl(a.coverId, "thumb")} alt="" fill unoptimized sizes="12rem" className="object-cover" />}</span>
                <span className="block p-2"><b className="block truncate">{a.name}</b><span className="text-muted">{a.count} Medien {day(a.start)}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="card space-y-4 p-5">
        <label className="block"><span className="label">Titel</span><input className="field" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
        <Num label="Seiten" value={pages} min={2} max={300} step={print.pageMultiple} onChange={(v) => setPages(Math.round(v))} />
        {badCount && <p role="alert" className="text-xs text-danger">Die Seitenzahl muss durch {print.pageMultiple} teilbar sein.</p>}
        <PrintForm value={print} onChange={setPrint} icc={icc} />
        {error && <p role="alert" className="text-danger">{error}</p>}
        <button className="btn btn-primary w-full" disabled={!album || invalid || busy} onClick={create}>{busy ? "Lege an …" : album ? "Buch anlegen" : "Zuerst ein Album wählen"}</button>
      </section>
    </div>
  );
}
