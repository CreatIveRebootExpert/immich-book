"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { api } from "@/lib/fetcher";
import type { Photo, PhotoDetails } from "@/lib/immich/types";
import { imageUrl } from "../render/PageLayer";
import { placePhoto } from "./actions";
import { Dialog } from "./ui";

export function PhotoDialog({ photo, canSearch, onSimilar, onClose }: { photo: Photo; canSearch: boolean; onSimilar: (p: Photo) => void; onClose: () => void }) {
  const [d, setD] = useState<PhotoDetails | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const stop = new AbortController();
    api<PhotoDetails>(`/api/assets/${photo.id}/details`, { signal: stop.signal }).then(setD, (e: Error) => { if (e.name !== "AbortError") setError(e.message); });
    return () => stop.abort();
  }, [photo.id]);
  const rows: [string, string | null | undefined][] = [
    ["Aufgenommen", new Date(photo.takenAt).toLocaleString("de-DE", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })], ["Ort", photo.place], ["Personen", photo.people.join(", ")],
    ["Schlagworte", photo.tags.join(", ")], ["Beschreibung", photo.description], ["Bewertung", photo.rating ? `${photo.rating} von 5` : null], ["Kamera", photo.camera],
    ...Object.entries(d?.exif ?? {}), ["Größe", `${photo.width} × ${photo.height} Pixel`], ["Erkannter Text", d?.ocr.map((o) => o.text).join(" / ")],
  ];
  return (
    <Dialog title={photo.name} onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="relative mx-auto self-start" style={{ aspectRatio: `${photo.width}/${photo.height}`, width: `min(100%, ${(62 * photo.width) / photo.height}vh)` }}>
          <Image src={imageUrl(photo.id, "medium")} alt={photo.name} fill unoptimized sizes="50rem" />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
            {d?.faces.map((f, i) => <rect key={i} data-face={f.name ?? ""} x={f.x} y={f.y} width={f.w} height={f.h} fill="none" stroke="#ffd34d" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
            {d?.ocr.map((o, i) => <polygon key={i} data-ocr points={o.points.map((p) => p.join()).join(" ")} fill="none" stroke="#5ec8ff" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
          </svg>
          {d?.faces.map((f, i) => f.name && <span key={i} className="absolute rounded bg-black/70 px-1 text-xs text-white" style={{ left: `${f.x * 100}%`, top: `${(f.y + f.h) * 100}%` }}>{f.name}</span>)}
        </div>
        <div>
          {error && <p role="alert" className="mb-2 text-danger">{error}</p>}
          {!d && !error && <p className="mb-2 text-muted">Metadaten werden geladen …</p>}
          <dl className="space-y-1.5">{rows.map(([k, v]) => v && <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
          <div className="mt-4 flex flex-col gap-2">
            <button className="btn btn-primary" onClick={() => { placePhoto(photo); onClose(); }}>Auf die Seite setzen</button>
            {canSearch && <button className="btn" onClick={() => onSimilar(photo)}>Ähnliche Fotos</button>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
