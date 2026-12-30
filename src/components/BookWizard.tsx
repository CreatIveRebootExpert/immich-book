"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { avoidBlocked } from "@/lib/book/blocked";
import { pageLabel } from "@/lib/book/cover";
import { facingIndex, pagePrint, pageSide } from "@/lib/book/geometry";
import { DEFAULT_PRINT, FORMATS } from "@/lib/book/presets";
import { tripWorld, chosenStyle, composeBook, selectPhotos, styledBook, tripPages, type ChapterMode, type DesignChoice } from "@/lib/book/setup";
import { findSpots, hasRoute, planTrip, suggestPlaces, type Trip } from "@/lib/book/trip";
import type { Asset, Book } from "@/lib/book/types";
import { styleFonts } from "@/lib/design/apply";
import { STYLES } from "@/lib/design/styles";
import { api } from "@/lib/fetcher";
import { browserMetrics, ensureFonts, setCustomFonts } from "@/lib/fonts/browser";
import { FONTS, type CustomFont } from "@/lib/fonts/catalog";
import type { Album } from "@/lib/immich/types";
import { dateRange, suggestGroupPages, suggestPages, type Arranged, type CoverSetup, type Variety } from "@/lib/layout/chapters";
import { VARIETIES } from "@/lib/layout/rhythm";
import { outOfSeries } from "@/lib/book/series";
import { usable, withoutDuplicates } from "@/lib/layout/solver";
import { ClaudeTexts } from "./ClaudeTexts";
import { Num } from "./editor/ui";
import { PeoplePicker } from "./PeoplePicker";
import { PrintForm, printErrors } from "./PrintForm";
import { imageUrl, MiniPage } from "./render/PageLayer";
import { loadLooks, withSeries, type Looks } from "./series";
import { SeriesList } from "./SeriesList";
import { browserDetail, browserWorld } from "@/lib/geo/browser";
import type { World } from "@/lib/geo/world";
import { TripStep } from "./trip/TripStep";

type StepId = "album" | "people" | "series" | "title" | "print" | "size" | "design" | "chapters" | "texts";
const STEPS: { id: StepId; name: string }[] = [
  { id: "album", name: "Album" }, { id: "people", name: "Personen" }, { id: "series", name: "Serien" }, { id: "title", name: "Titel" }, { id: "print", name: "Druck" },
  { id: "size", name: "Umfang" }, { id: "design", name: "Gestaltung" }, { id: "chapters", name: "Kapitel" }, { id: "texts", name: "Texte" },
];
const DENSITIES = [
  { id: "airy", name: "Luftig", hint: "etwa 2 Fotos je Seite", perPage: 2 },
  { id: "normal", name: "Normal", hint: "3 bis 4 Fotos je Seite", perPage: 3.5 },
  { id: "dense", name: "Dicht", hint: "etwa 5 Fotos je Seite", perPage: 5 },
] as const;
const COVERS: { id: CoverSetup["design"]; name: string; hint: string }[] = [
  { id: "title-photo", name: "Großes Foto mit Titel", hint: "Foto über zwei Drittel, darunter Dachzeile, Titel und Untertitel" },
  { id: "title-ornament", name: "Titel mit Ornament", hint: "Ohne Foto, das Leitmotiv des Stils oben und unten" },
  { id: "simple", name: "Foto mit Überschrift", hint: "Titel über einem Foto mit Rand" },
];

const CHAPTERS: { id: ChapterMode; name: string; hint: string }[] = [
  { id: "blank", name: "Blanko", hint: "Keine Kapitelseiten, die Fotos laufen durch." },
  { id: "smart", name: "Intelligent", hint: "Kapitelseiten, wo eine lange Pause oder ein Ortswechsel liegt." },
  { id: "trip", name: "Reise", hint: "Ein Kapitel je Aufenthalt. Klick auf einen Punkt für Name und Radius, auf eine Strecke für das Verkehrsmittel. Gestrichelte Strecken sind geschätzt." },
];
/** `places: null` heißt: noch nichts geändert, es gelten die Vorschläge. */
type TripDraft = Omit<Trip, "places"> & { places: Trip["places"] | null };
const NEW_TRIP: TripDraft = { places: null, modes: {}, icons: false, route: false };
const NO_TITLES: Record<ChapterMode, Record<string, string>> = { blank: {}, smart: {}, trip: {} };

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("de-DE") : "");

export function BookWizard({ icc, fonts, aiReady, format }: { icc: { id: string; name: string }[]; fonts: CustomFont[]; aiReady: boolean; format?: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [filter, setFilter] = useState("");
  const [album, setAlbum] = useState<Album | null>(null);
  const [loaded, setLoaded] = useState<{ album: string; photos: Asset[] } | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [seriesOff, setSeriesOff] = useState(false);
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const [measured, setMeasured] = useState<{ album: string; looks: Looks } | null>(null);
  const [progress, setProgress] = useState(0);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [overline, setOverline] = useState<string | null>(null);
  const [print, setPrint] = useState(() => {
    const f = FORMATS.find((f) => f.id === format);
    return f ? { ...DEFAULT_PRINT, width: f.width, height: f.height } : DEFAULT_PRINT;
  });
  const [density, setDensity] = useState<(typeof DENSITIES)[number]["id"]>("normal");
  const [variety, setVariety] = useState<Variety>("varied");
  const [ownPages, setOwnPages] = useState<number | null>(null);
  const [styleId, setStyleId] = useState(STYLES[0].value.id);
  const [titleFont, setTitleFont] = useState<string | null>(null);
  const [bodyFont, setBodyFont] = useState<string | null>(null);
  const [cover, setCover] = useState<CoverSetup["design"]>("title-photo");
  const [coverPhoto, setCoverPhoto] = useState<string | null>(null);
  const [chosenMode, setMode] = useState<ChapterMode>("smart");
  const [tripDraft, setTrip] = useState<TripDraft>(NEW_TRIP);
  /** Jeder Modus teilt anders auf, daher merkt sich jeder seine eigenen Titel. */
  const [allTitles, setAllTitles] = useState(NO_TITLES);
  const [byClaude, setByClaude] = useState(false);
  const [wish, setWish] = useState("");
  const [allowNames, setAllowNames] = useState(false);
  /** Angelegtes Buch, für das noch Texte von Claude ausstehen */
  const [created, setCreated] = useState("");
  const [preview, setPreview] = useState<(Arranged & { book: Book }) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCustomFonts(fonts);
    api<{ albums: Album[] }>("/api/albums").then((r) => setAlbums(r.albums), (e: Error) => setError(e.message));
  }, [fonts]);
  useEffect(() => {
    if (!album) return;
    const c = new AbortController();
    api<{ photos: Asset[] }>(`/api/albums/${album.id}?faces=1`, { signal: c.signal }).then((r) => setLoaded({ album: album.id, photos: r.photos }), (e: Error) => { if (!c.signal.aborted) setError(e.message); });
    return () => c.abort();
  }, [album]);
  useEffect(() => {
    if (seriesOff || !loaded || loaded.album !== album?.id) return;
    const c = new AbortController();
    loadLooks(loaded.album, loaded.photos.map((p) => p.id), setProgress, c.signal).then((looks) => setMeasured({ album: loaded.album, looks }), (e: Error) => { if (!c.signal.aborted) setError(e.message); });
    return () => c.abort();
  }, [loaded, album, seriesOff]);

  const photos = loaded && loaded.album === album?.id ? loaded.photos : null;
  const ready = seriesOff || measured?.album === album?.id;
  const marked = useMemo(
    () => (photos ? withSeries(avoidBlocked(photos, blocked), measured && measured.album === album?.id ? measured.looks : {}, { off: seriesOff, picks }) : []),
    [photos, blocked, measured, album, seriesOff, picks],
  );
  const allowed = usable(marked);
  const favorites = allowed.filter((p) => p.favorite).length;
  const selected = selectPhotos(allowed, { favoritesOnly });
  const perPage = DENSITIES.find((d) => d.id === density)!.perPage;
  const travelled = useMemo(() => withoutDuplicates(selectPhotos(usable(marked), { favoritesOnly })), [marked, favoritesOnly]);
  const hasPlaces = travelled.some((p) => p.gps);
  const mode = chosenMode === "trip" && !hasPlaces ? "smart" : chosenMode;
  // undefined: noch nicht geladen; null: nicht ladbar, dann fehlen nur Karte und Meer.
  const [world, setWorld] = useState<World | null>();
  useEffect(() => {
    if (mode !== "trip" || world) return;
    let live = true;
    browserWorld().then((w) => { if (live) setWorld(w); }, () => { if (live) setWorld(null); });
    return () => { live = false; };
  }, [mode, world]);
  const trip = useMemo((): Trip | null => (mode === "trip" ? { ...tripDraft, places: tripDraft.places ?? suggestPlaces(findSpots(travelled)) } : null), [mode, tripDraft, travelled]);
  const plan = useMemo(() => trip && planTrip(travelled, trip, world), [trip, travelled, world]);
  const chapterTitles = allTitles[mode];
  const setTitleOf = (id: string, text: string) => setAllTitles({ ...allTitles, [mode]: { ...chapterTitles, [id]: text } });
  const suggest = (each: number) => (plan && trip ? suggestGroupPages(plan.visits, hasRoute(trip, plan), variety, each, print.pageMultiple) : suggestPages(selected, variety, each, print.pageMultiple, mode === "smart"));
  const pages = ownPages ?? (selected.length ? suggest(perPage) : 24);
  const badCount = pages % print.pageMultiple !== 0 || pages < 2 || pages > 300;
  const needed = plan && trip ? tripPages(plan, trip, print) : 0;
  const tooFew = pages < needed;
  const printOk = Object.keys(printErrors(print)).length === 0;
  const dates = dateRange([...selected].sort((a, b) => a.takenAt.localeCompare(b.takenAt)));
  const design: DesignChoice = { style: styleId, titleFont, bodyFont, setup: { favoritesOnly, chapters: mode, ...(trip ? { trip } : {}), variety, chapterTitles, cover: { design: cover, photo: coverPhoto, overline: overline ?? dates, subtitle } } };
  const name = title.trim() || album?.name || "";

  const valid: Record<StepId, boolean> = { album: !!album && !!photos?.length, people: selected.length > 0, series: ready, title: !!name, print: printOk, size: !badCount, design: true, chapters: !tooFew, texts: true };
  const steps = STEPS.filter((s) => s.id !== "texts" || aiReady);
  const reachable = (i: number) => steps.slice(0, i).every((s) => valid[s.id]);
  const current = steps[step].id;
  const showPreview = current === "design" || current === "chapters" || current === "texts";
  const hasChapters = mode !== "blank" && !!preview?.chapters.length;

  // Die Vorschau baut dasselbe Buch wie der Server, mit denselben Schriftmaßen.
  const wanted = showPreview && photos && ready && printOk && !badCount && !tooFew && (mode !== "trip" || world !== undefined) ? JSON.stringify({ design, print, pages, name }) : "";
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const timer = setTimeout(async () => {
      const w = JSON.parse(wanted) as { design: DesignChoice; print: typeof DEFAULT_PRINT; pages: number; name: string };
      const style = chosenStyle(w.design, w.print);
      await ensureFonts(styleFonts(style));
      if (!live) return;
      let n = 0;
      const makeId = () => `v${n++}`;
      // Ohne die feine Landschaft bleibt die grobe.
      const near = world && w.design.setup.trip ? await tripWorld(marked, w.design.setup, async () => world, browserDetail).catch(() => world) : world;
      if (!live) return;
      setPreview(composeBook({ book: styledBook(w.print, w.pages, style, makeId), photos: marked, title: w.name, setup: w.design.setup, world: near, metrics: browserMetrics, makeId }));
    }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [wanted, marked, world]);

  async function create(empty = false) {
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/api/projects", { body: { title: name, albumId: album!.id, pageCount: pages, print, blockedPeople: blocked, series: { off: seriesOff, picks }, ...(empty ? {} : { design, aiAllowNames: allowNames }) } });
      if (!empty && byClaude && hasChapters) setCreated(id);
      else router.push(`/projects/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  if (created) return <ClaudeTexts id={created} setup={design.setup} wish={wish} />;

  const shown = (albums ?? []).filter((a) => a.name.toLowerCase().includes(filter.toLowerCase()));
  const coverChoices = [...withoutDuplicates(selected)].sort((a, b) => Number(b.favorite) - Number(a.favorite)).slice(0, 12);
  const fontSelect = (label: string, value: string | null, set: (v: string | null) => void, fallback: string) => (
    <label className="block">
      <span className="label">{label}</span>
      <select className="field" value={value ?? ""} onChange={(e) => set(e.target.value || null)}>
        <option value="">Wie im Stil ({fallback})</option>
        {[...fonts.map((f) => f.family), ...FONTS.map((f) => f.family)].map((f) => <option key={f}>{f}</option>)}
      </select>
    </label>
  );
  const base = STYLES.find((s) => s.value.id === styleId)!.value;

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-2" aria-label="Schritte">
        {steps.map((s, i) => (
          <li key={s.id}><button className={`btn ${i === step ? "btn-primary" : ""}`} aria-current={i === step ? "step" : undefined} disabled={!reachable(i)} onClick={() => setStep(i)}>{i + 1}. {s.name}</button></li>
        ))}
      </ol>

      <div className={showPreview ? "grid items-start gap-6 lg:grid-cols-[1fr_24rem]" : ""}>
        <section className="card space-y-4 p-5">
          {current === "album" && (
            <>
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold">Album</h2>
                <input className="field ml-auto max-w-56" placeholder="Album suchen" aria-label="Album suchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
              </div>
              {!albums && !error && <p className="text-muted">Alben werden geladen …</p>}
              {albums && !shown.length && <p className="text-muted">Kein passendes Album gefunden.</p>}
              <ul className="grid max-h-[50vh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-4">
                {shown.map((a, i) => (
                  <li key={a.id}>
                    <button className={`w-full cursor-pointer overflow-hidden rounded-lg border text-left ${album?.id === a.id ? "border-accent ring-2 ring-accent" : "border-line"}`} aria-pressed={album?.id === a.id}
                      onClick={() => { setAlbum(a); if (!title || title === album?.name) setTitle(a.name); setCoverPhoto(null); setAllTitles(NO_TITLES); setTrip(NEW_TRIP); setMode(chosenMode === "trip" ? "smart" : chosenMode); setOverline(null); setOwnPages(null); setPreview(null); setBlocked([]); setPicks({}); setProgress(0); setError(""); }}>
                      <span className="relative block aspect-[4/3] bg-paper">{a.coverId && <Image src={imageUrl(a.coverId, "thumb")} alt="" fill unoptimized sizes="12rem" loading={i < 4 ? "eager" : "lazy"} className="object-cover" />}</span>
                      <span className="block p-2"><b className="block truncate">{a.name}</b><span className="text-muted">{a.count} Medien {day(a.start)}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              {album && !photos && !error && <p role="status" className="text-muted">Fotos und Gesichter werden gelesen …</p>}
              {photos && (
                <fieldset className="space-y-1">
                  <legend className="label">Welche Fotos?</legend>
                  <label className="flex items-center gap-2"><input type="radio" name="photos" className="accent-accent" checked={!favoritesOnly} onChange={() => setFavoritesOnly(false)} />Alle {photos.length} Fotos, Serienbilder nur einmal</label>
                  <label className="flex items-center gap-2"><input type="radio" name="photos" className="accent-accent" checked={favoritesOnly} disabled={!favorites} onChange={() => setFavoritesOnly(true)} />Nur die {favorites} Favoriten</label>
                </fieldset>
              )}
            </>
          )}

          {current === "people" && photos && <PeoplePicker assets={photos} blocked={blocked} onChange={(ids) => { setBlocked(ids); setCoverPhoto(null); setOwnPages(null); }} />}
          {current === "people" && !selected.length && <p role="alert" className="text-danger">So bleibt kein Foto für das Buch übrig.</p>}

          {current === "series" && photos && (
            <div className="space-y-3">
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={!seriesOff} onChange={(e) => { setSeriesOff(!e.target.checked); setOwnPages(null); }} /><span>Aus Serien nur das beste Foto: fast gleiche Aufnahmen kurz nacheinander, das schärfste gewinnt</span></label>
              {!seriesOff && !ready && (
                <div role="status" className="space-y-1">
                  <p>{progress} von {photos.length} Fotos geprüft. Beim ersten Mal dauert das, danach geht es schnell.</p>
                  <progress className="w-full accent-accent" max={photos.length} value={progress} aria-label="Fortschritt" />
                </div>
              )}
              {!seriesOff && ready && <SeriesList assets={marked} picks={picks} onChange={(p) => { setPicks(p); setOwnPages(null); }} />}
            </div>
          )}

          {current === "title" && (
            <div className="max-w-lg space-y-3">
              <label className="block"><span className="label">Titel</span><input className="field" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="block"><span className="label">Untertitel (optional)</span><input className="field" value={subtitle} maxLength={120} onChange={(e) => setSubtitle(e.target.value)} /></label>
              <label className="block"><span className="label">Dachzeile über dem Titel</span><input className="field" value={overline ?? dates} maxLength={80} onChange={(e) => setOverline(e.target.value)} /></label>
              {aiReady && <label className="block"><span className="label">Anlass in einem Satz (optional, hilft Claude bei den Texten)</span><input className="field" value={wish} maxLength={500} onChange={(e) => setWish(e.target.value)} placeholder="Zum Beispiel: unsere erste Reise mit dem Zelt" /></label>}
            </div>
          )}

          {current === "print" && <div className="max-w-xl"><PrintForm value={print} onChange={setPrint} icc={icc} /></div>}

          {current === "size" && (
            <div className="max-w-lg space-y-3">
              <fieldset className="space-y-1">
                <legend className="label">Wie abwechslungsreich?</legend>
                {VARIETIES.map((v) => (
                  <label key={v.id} className="flex items-start gap-2"><input type="radio" name="variety" className="mt-1 accent-accent" checked={variety === v.id} onChange={() => { setVariety(v.id); setOwnPages(null); }} /><span>{v.name} <span className="text-muted">{v.hint}</span></span></label>
                ))}
              </fieldset>
              <fieldset className="space-y-1">
                <legend className="label">Wie dicht sollen die Seiten sein?</legend>
                {DENSITIES.map((d) => (
                  <label key={d.id} className="flex items-center gap-2"><input type="radio" name="density" className="accent-accent" checked={density === d.id && ownPages === null} onChange={() => { setDensity(d.id); setOwnPages(null); }} />{d.name}<span className="text-muted">{d.hint}, {suggest(d.perPage)} Seiten</span></label>
                ))}
              </fieldset>
              <Num label="Seiten" value={pages} min={2} max={300} step={print.pageMultiple} onChange={(v) => setOwnPages(Math.round(v))} />
              {badCount && <p role="alert" className="text-xs text-danger">Die Seitenzahl muss durch {print.pageMultiple} teilbar sein.</p>}
              <p className="text-muted">{selected.length} Fotos</p>
            </div>
          )}

          {current === "design" && (
            <div className="space-y-4">
              <div>
                <span className="label">Buchstil</span>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {STYLES.map(({ name: label, value: v }) => (
                    <li key={v.id}>
                      <button className="w-full cursor-pointer rounded border border-line p-3 text-left aria-pressed:ring-2 aria-pressed:ring-accent" style={{ background: v.colors.paper, color: v.colors.title }} aria-pressed={styleId === v.id} aria-label={`Buchstil ${label}`} onClick={() => setStyleId(v.id)}>
                        <b className="block text-base">{label}</b>
                        <span className="block text-xs" style={{ color: v.colors.ink }}>{v.roles.title.font} · {v.roles.body.font}</span>
                        <span className="mt-1 block h-1 w-10 rounded" style={{ background: v.colors.accent }} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {fontSelect("Schrift der Titel", titleFont, setTitleFont, base.roles.title.font)}
                {fontSelect("Schrift der Texte", bodyFont, setBodyFont, base.roles.body.font)}
              </div>
              <fieldset className="space-y-1">
                <legend className="label">Titelseite</legend>
                {COVERS.map((c) => (
                  <label key={c.id} className="flex items-start gap-2"><input type="radio" name="cover" className="mt-1 accent-accent" checked={cover === c.id} onChange={() => setCover(c.id)} /><span>{c.name} <span className="text-muted">{c.hint}</span></span></label>
                ))}
              </fieldset>
              {cover !== "title-ornament" && (
                <div>
                  <span className="label">Titelfoto</span>
                  <ul className="flex flex-wrap gap-2">
                    <li><button className="btn h-16 aria-pressed:ring-2 aria-pressed:ring-accent" aria-pressed={!coverPhoto} onClick={() => setCoverPhoto(null)}>Automatisch</button></li>
                    {coverChoices.map((p, i) => (
                      <li key={p.id}><button className="relative block h-16 w-16 cursor-pointer overflow-hidden rounded border border-line aria-pressed:ring-2 aria-pressed:ring-accent" aria-pressed={coverPhoto === p.id} aria-label={`Titelfoto ${i + 1}`} onClick={() => setCoverPhoto(p.id)}><Image src={imageUrl(p.id, "thumb")} alt="" fill unoptimized sizes="4rem" className="object-cover" /></button></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {current === "chapters" && (
            <div className="space-y-3">
              <fieldset className="segments">
                <legend className="sr-only">Kapitel</legend>
                {CHAPTERS.map((c) => <label key={c.id}><input type="radio" name="chapters" checked={mode === c.id} disabled={c.id === "trip" && !hasPlaces} onChange={() => setMode(c.id)} />{c.name}</label>)}
              </fieldset>
              <p className="text-muted">{CHAPTERS.find((c) => c.id === mode)!.hint}{!hasPlaces && " „Reise“ geht hier nicht: Kein Foto der Auswahl hat einen Aufnahmeort."}</p>
              {tooFew && (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-danger">
                  {needed > 300
                    ? <p>Das sind zu viele Kapitel für ein Buch. Bitte größere Radien wählen, damit Orte zusammenfallen.</p>
                    : <><p>Dafür braucht es mindestens {needed} Seiten, gewählt sind {pages}.</p><button type="button" className="btn" onClick={() => setOwnPages(needed)}>{needed} Seiten nehmen</button></>}
                </div>
              )}
              {plan && trip && <TripStep style={base} plan={plan} trip={trip} onChange={setTrip} titles={chapterTitles} onTitle={setTitleOf} pageOf={(id) => { const c = tooFew ? null : preview?.chapters.find((x) => x.id === id); return c ? pageLabel(print, c.page) : null; }} />}
              {mode === "smart" && preview && !preview.chapters.length && <p className="text-muted">Keine Kapitel: Die Fotos hängen zeitlich zusammen oder das Buch hat dafür zu wenige Seiten.</p>}
              {mode === "smart" && !!preview?.chapters.length && (
                <ul className="space-y-2">
                  {preview.chapters.map((c, i) => (
                    <li key={c.id}>
                      <label className="block"><span className="label">{i + 1}. {c.overline} · {c.assets.length} Fotos · {pageLabel(print, c.page)}</span>
                        <input className="field" maxLength={60} aria-label={`Titel von Kapitel ${i + 1}`} value={chapterTitles[c.id] ?? c.title} placeholder={c.title} onChange={(e) => setTitleOf(c.id, e.target.value)} />
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {current === "texts" && (
            <div className="space-y-3">
              <fieldset className="space-y-1">
                <legend className="label">Wer schreibt die Kapiteltexte?</legend>
                <label className="flex items-start gap-2"><input type="radio" name="writer" className="mt-1 accent-accent" checked={!byClaude || !hasChapters} onChange={() => setByClaude(false)} />Niemand: Datum und Ort genügen</label>
                <label className="flex items-start gap-2"><input type="radio" name="writer" className="mt-1 accent-accent" checked={byClaude && hasChapters} disabled={!hasChapters} onChange={() => setByClaude(true)} />Claude, sparsam: Titel und zwei bis drei Sätze je Kapitel</label>
              </fieldset>
              {!hasChapters && <p className="text-muted">Ohne Kapitelseiten gibt es nichts zu schreiben.</p>}
              {byClaude && hasChapters && (
                <div className="space-y-2 rounded-md border border-line p-3">
                  <p>An Anthropic gehen Buchtitel, Anlass und je Kapitel Zeitraum, Orte, Fotozahl, einige Beschreibungen und Schlagworte, nie Fotos.{mode === "trip" && " Dazu die Namen der Sammelspots, aber keine Koordinaten und keine Verkehrsmittel."} Anthropic speichert Anfragen an dieses Modell 30 Tage.</p>
                  <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 accent-accent" checked={allowNames} onChange={(e) => setAllowNames(e.target.checked)} /><span>Personennamen mitsenden. Die Freigabe gilt für dieses Buch, auch für Agenten.</span></label>
                  <p className="text-muted">Die Kosten siehst du nach dem Anlegen, bevor etwas gesendet wird.</p>
                </div>
              )}
            </div>
          )}
        </section>

        {showPreview && <Preview result={tooFew ? null : preview} waiting={tooFew ? "Die Vorschau folgt, sobald die Seitenzahl reicht." : "Vorschau wird gebaut …"} print={print} series={selectPhotos(marked, { favoritesOnly }).filter(outOfSeries).length} />}
      </div>

      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>Zurück</button>
        {step < steps.length - 1
          ? <button className="btn btn-primary" disabled={!reachable(step + 1)} onClick={() => setStep(step + 1)}>Weiter</button>
          : <button className="btn btn-primary" disabled={!reachable(steps.length) || busy} onClick={() => void create()}>{busy ? "Lege an …" : "Buch anlegen"}</button>}
        <button className="btn ml-auto" disabled={!album || (!photos && !error) || !name || !printOk || badCount || busy} onClick={() => void create(true)}>Leeres Buch anlegen</button>
      </div>
    </div>
  );
}

/** Titelseite, erste Kapitelseite und erste Fotoseite, gezeichnet wie im Editor und im Druck */
function Preview({ result, waiting, print, series }: { result: (Arranged & { book: Book }) | null; waiting: string; print: typeof DEFAULT_PRINT; series: number }) {
  if (!result) return <aside className="card p-5 text-muted" role="status">{waiting}</aside>;
  const { book, chapters, intro, omitted, tight } = result;
  const chapterPages = new Set(chapters.map((c) => c.page));
  const first = chapters[0]?.page ?? 0;
  // Ein paar Fotoseiten hintereinander zeigen den Wechsel der Seitenarten.
  const content = book.pages.map((_, i) => i).filter((i) => i > first && !chapterPages.has(i) && book.pages[i].elements.some((e) => e.type === "photo")).slice(0, 4);
  const sample = [{ index: 0, label: "Titelseite" }, ...(intro !== null ? [{ index: intro, label: "Reiseroute" }] : []), ...(chapters[0] ? [{ index: chapters[0].page, label: "Kapitelseite" }] : []), ...content.map((index) => ({ index, label: pageLabel(print, index) }))];
  return (
    <aside className="card space-y-3 p-4" data-testid="preview">
      <h2 className="font-semibold">Vorschau</h2>
      <ul className="grid grid-cols-2 gap-3">
        {sample.map(({ index, label }) => (
          <li key={index}><div className="overflow-hidden rounded border border-line"><MiniPage page={book.pages[index]} facing={book.pages[facingIndex(book.pages.length, index, !!print.cover) ?? -1]} side={pageSide(index)} print={pagePrint(book.print, index)} assets={book.assets} scope={`w${index}`} /></div><span className="text-xs text-muted">{label}</span></li>
        ))}
      </ul>
      <p className="text-muted">{book.pages.length - (print.cover ? 2 : 0)} Seiten{chapters.length ? `, ${chapters.length} Kapitel` : ""}. {series ? `${series} Fotos aus Serien bleiben draußen. ` : ""}{omitted ? `${omitted} Fotos finden keinen Platz (doppelte Aufnahmen oder zu wenige Seiten).` : `Alle ${series ? "übrigen " : ""}Fotos sind untergebracht.`}</p>
      {tight.length > 0 && <p role="alert" className="text-warn">Ein Text passt nicht ganz: {tight.map((i) => pageLabel(print, i)).join(", ")}.</p>}
    </aside>
  );
}
