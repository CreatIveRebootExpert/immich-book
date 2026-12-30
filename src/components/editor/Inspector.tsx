"use client";
import { pageLabel } from "@/lib/book/cover";
import type { RefObject } from "react";
import { effectiveDpi, pictureRect } from "@/lib/book/geometry";
import { captionText } from "@/lib/book/parts";
import { NO_EFFECTS, TEXT_ROLES } from "@/lib/book/schema";
import type { Frame } from "@/lib/book/schema";
import type { Effects, Element, OrnamentElement, PhotoElement, ShapeElement, TextElement, TextRole } from "@/lib/book/types";
import { browserMetrics } from "@/lib/fonts/browser";
import { ORNAMENTS } from "@/lib/design/ornaments";
import { FONTS } from "@/lib/fonts/catalog";
import { layoutText } from "@/lib/render/text";
import { FramePicker } from "../FramePicker";
import { useFontVersion } from "../render/PageLayer";
import { addFrame, addText, align, copy, distribute, duplicate, layer, paste, remove, setFrame, setRole, setShapeFrame, spanSpread, toggleLock, type Align } from "./actions";
import { smartCrop } from "@/lib/layout/solver";
import { edit, selected, useEditor } from "./store";
import { Color, IconButton, Num, Slider } from "./ui";

export function Inspector({ textRef }: { textRef: RefObject<HTMLTextAreaElement | null> }) {
  const doc = useEditor((s) => s.doc);
  const page = useEditor((s) => s.page);
  const selection = useEditor((s) => s.selection);
  const els = selected({ doc, page, selection });
  const locked = doc.pages[page].locked;
  const one = els.length === 1 ? els[0] : null;
  const put = (key: "x" | "y" | "w" | "h" | "rotation" | "opacity") => (v: number) => edit([one!.id], (e) => { e[key] = v; });
  return (
    <aside className="w-72 shrink-0 overflow-y-auto border-l border-line bg-panel p-4" aria-label="Eigenschaften">
      {!els.length && (
        <div className="space-y-3">
          <h2 className="font-semibold">{pageLabel(doc.print, page)}</h2>
          <button className="btn w-full" disabled={locked} onClick={addText}>Text hinzufügen</button>
          <button className="btn w-full" disabled={locked} onClick={addFrame}>Leeren Fotorahmen hinzufügen</button>
          <button className="btn w-full" disabled={locked} onClick={() => paste()}>Einfügen</button>
          <button className="btn w-full" aria-pressed={locked} onClick={toggleLock}>{locked ? "Seite entsperren" : "Seite sperren"}</button>
          <p className="text-muted">Gesperrte Seiten bleiben auch bei der automatischen Anordnung unverändert.</p>
        </div>
      )}
      {els.length > 0 && (
        <fieldset disabled={locked} className="space-y-4">
          <div className="flex flex-wrap gap-1">
            {(["left", "hcenter", "right", "top", "vcenter", "bottom"] as Align[]).map((a) => <IconButton key={a} icon={a as "left"} label={{ left: "Links", hcenter: "Waagerecht mittig", right: "Rechts", top: "Oben", vcenter: "Senkrecht mittig", bottom: "Unten" }[a] + " ausrichten"} onClick={() => align(a)} />)}
            <IconButton icon="distx" label="Waagerecht verteilen" disabled={els.length < 3} onClick={() => distribute("x")} />
            <IconButton icon="disty" label="Senkrecht verteilen" disabled={els.length < 3} onClick={() => distribute("y")} />
            <IconButton icon="front" label="Nach vorn" onClick={() => layer("forward")} />
            <IconButton icon="back" label="Nach hinten" onClick={() => layer("backward")} />
            <IconButton icon="copy" label="Duplizieren" onClick={duplicate} />
            <IconButton icon="trash" label="Löschen" className="btn btn-icon btn-danger" onClick={remove} />
          </div>
          {!one && <p>{els.length} Elemente ausgewählt <button className="btn" onClick={copy}>Kopieren</button></p>}
          {one && (
            <>
              {one.type === "photo" && <PhotoFields key={one.id} el={one} />}
              {one.type === "text" && <TextFields key={one.id} el={one} textRef={textRef} />}
              {one.type === "shape" && <ShapeFields key={one.id} el={one} />}
              {one.type === "ornament" && <OrnamentFields key={one.id} el={one} />}
              <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
                <Num label="Links" unit="mm" value={one.x} onChange={put("x")} />
                <Num label="Oben" unit="mm" value={one.y} onChange={put("y")} />
                <Num label="Breite" unit="mm" min={1} value={one.w} onChange={put("w")} />
                <Num label="Höhe" unit="mm" min={1} value={one.h} onChange={put("h")} />
                <Num label="Drehung" unit="°" min={-360} max={360} value={one.rotation} onChange={put("rotation")} />
              </div>
              {one.type !== "text" && (
                <label className="block">
                  <span className="label">Über den Falz</span>
                  <select className="field" value={one.across} onChange={(e) => edit([one.id], (x) => { x.across = e.target.value as Element["across"]; })}>
                    <option value="no">Am Falz abschneiden</option>
                    <option value="below">Auf der Gegenseite hinter dem Inhalt</option>
                    <option value="above">Auf der Gegenseite vor dem Inhalt</option>
                  </select>
                </label>
              )}
              <Slider key={`o-${one.id}`} label="Deckkraft" value={one.opacity} neutral={1} delay={0} onChange={(v) => edit([one.id], (e) => { e.opacity = v; }, `opacity-${one.id}`)} />
            </>
          )}
        </fieldset>
      )}
    </aside>
  );
}

function PhotoFields({ el }: { el: PhotoElement }) {
  const asset = useEditor((s) => (el.assetId ? s.assets[el.assetId] : undefined));
  const minDpi = useEditor((s) => s.doc.print.minDpi);
  const cropping = useEditor((s) => s.cropping === el.id);
  const put = (fn: (e: PhotoElement) => void, key?: string) => edit([el.id], (e) => { if (e.type === "photo") fn(e); }, key ? `${key}-${el.id}` : null);
  if (!asset) return <div className="space-y-3"><p className="text-muted">Leerer Rahmen: Ziehe ein Foto hinein oder doppelklicke eines in der Liste.</p><FrameFields el={el} /></div>;
  const dpi = Math.round(effectiveDpi(asset, el));
  const fx = (key: Exclude<keyof Effects, "outlineOnly">, label: string, min = 0) => (
    <Slider label={label} min={min} max={1} value={el.effects[key]} onChange={(v) => put((e) => { e.effects[key] = v; }, key)} />
  );
  const changed = JSON.stringify(el.effects) !== JSON.stringify(NO_EFFECTS);
  return (
    <div className="space-y-3">
      <p className="truncate font-medium" title={asset.name}>{asset.name}</p>
      <p className={dpi < minDpi ? "text-danger" : "text-muted"} data-testid="dpi">{dpi} dpi im Druck{dpi < minDpi && ", zu wenig für diese Größe"}</p>
      <div className="flex flex-wrap gap-1.5">
        <button className="btn" aria-pressed={cropping} onClick={() => useEditor.setState({ cropping: cropping ? null : el.id })}>Ausschnitt</button>
        <button className="btn" onClick={() => put((e) => { e.crop = smartCrop(asset, pictureRect(e)); })}>Automatisch</button>
        <button className="btn" onClick={() => spanSpread(el.id)}>Über Doppelseite</button>
      </div>
      {cropping && <p className="text-muted">Ziehen verschiebt das Foto im Rahmen, Scrollen vergrößert. Esc beendet.</p>}
      <Slider percent label="Vergrößerung" min={1} max={10} step={0.05} neutral={1} delay={0} value={el.crop.zoom} onChange={(v) => put((e) => { e.crop.zoom = v; }, "crop")} />
      <details open className="space-y-2 border-t border-line pt-3">
        <summary className="mb-2 cursor-pointer font-medium">Effekte</summary>
        {fx("blur", "Unschärfe")}
        {fx("sharpen", "Nachschärfen")}
        {fx("outline", "Nachzeichnen")}
        {el.effects.outline > 0 && <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={el.effects.outlineOnly} onChange={(e) => put((x) => { x.effects.outlineOnly = e.target.checked; })} />Nur Linien zeigen</label>}
        {fx("grayscale", "Schwarzweiß")}
        {fx("sepia", "Sepia")}
        {fx("brightness", "Helligkeit", -1)}
        {fx("contrast", "Kontrast", -1)}
        {fx("saturation", "Sättigung", -1)}
        <button className="btn w-full" disabled={!changed} onClick={() => put((e) => { e.effects = { ...NO_EFFECTS }; })}>Effekte zurücksetzen</button>
      </details>
      <FrameFields el={el} />
    </div>
  );
}

function FrameFields({ el }: { el: PhotoElement }) {
  useFontVersion();
  const put = (fn: (e: PhotoElement) => void, key?: string) => edit([el.id], (e) => { if (e.type === "photo") fn(e); }, key ? `${key}-${el.id}` : null);
  const style = useEditor((s) => s.doc.style);
  const { polaroid, frame, caption } = el;
  const box = captionText(el);
  const metrics = box && browserMetrics(box.font, box.bold, box.italic);
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <h3 className="font-medium">Rahmen</h3>
      <FramePicker label="Rahmen" value={polaroid ? "polaroid" : (frame?.kind ?? "none")} extra={[{ value: "none", name: "Ohne", art: "none" }, { value: "polaroid", name: "Sofortbild", art: "polaroid" }]} style={style} onPick={(v) => setFrame(el.id, v)} />
      {polaroid ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Num label="Rand" unit="mm" min={0} max={50} step={0.5} value={polaroid.side} onChange={(v) => put((e) => { e.polaroid!.side = v; })} />
            <Num label="Unten" unit="mm" min={0} max={100} value={polaroid.bottom} onChange={(v) => put((e) => { e.polaroid!.bottom = v; })} />
            <Color label="Papier" value={polaroid.color} onChange={(v) => put((e) => { e.polaroid!.color = v; }, "paper")} />
          </div>
          {caption && (
            <>
              <label className="block"><span className="label">Bildunterschrift</span><input className="field" value={caption.text} maxLength={300} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => put((x) => { x.caption!.text = e.target.value; }, "caption")} /></label>
              {box && metrics && layoutText(box, metrics).overflow && <p role="alert" className="text-danger">Die Bildunterschrift passt nicht auf den Papierstreifen.</p>}
              <FontSelect value={caption.font} onChange={(v) => put((e) => { e.caption!.font = v; })} />
              <div className="grid grid-cols-2 gap-2">
                <Num label="Größe" unit="pt" min={4} max={400} value={caption.sizePt} onChange={(v) => put((e) => { e.caption!.sizePt = v; })} />
                <Color label="Farbe" value={caption.color} onChange={(v) => put((e) => { e.caption!.color = v; }, "caption-color")} />
              </div>
            </>
          )}
        </>
      ) : frame ? <OrnateFields frame={frame} onChange={(fn, key) => put((e) => fn(e.frame!), key)} /> : (
        <div className="grid grid-cols-3 gap-2">
          <Num label="Ecken" unit="mm" min={0} max={500} value={el.radius} onChange={(v) => put((e) => { e.radius = v; })} />
          <Num label="Rand" unit="mm" min={0} max={50} step={0.5} value={el.border.width} onChange={(v) => put((e) => { e.border.width = v; })} />
          <Color label="Randfarbe" value={el.border.color} onChange={(v) => put((e) => { e.border.color = v; }, "border")} />
        </div>
      )}
      <Slider label="Schatten" value={el.shadow} delay={0} onChange={(v) => put((e) => { e.shadow = v; }, "shadow")} />
    </div>
  );
}

/** Maße und Farben eines Schmuckrahmens */
function OrnateFields({ frame, onChange }: { frame: Frame; onChange: (fn: (f: Frame) => void, key?: string) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <Num label="Breite" unit="mm" min={0.2} max={50} step={0.5} value={frame.width} onChange={(v) => onChange((f) => { f.width = v; })} />
      <Color label="Farbe" value={frame.color} onChange={(v) => onChange((f) => { f.color = v; }, "frame-color")} />
      {frame.kind !== "wood" && <Color label="Papier" value={frame.paper} onChange={(v) => onChange((f) => { f.paper = v; }, "frame-paper")} />}
    </div>
  );
}

function ShapeFields({ el }: { el: ShapeElement }) {
  const put = (fn: (e: ShapeElement) => void, key?: string) => edit([el.id], (e) => { if (e.type === "shape") fn(e); }, key ? `${key}-${el.id}` : null);
  const style = useEditor((s) => s.doc.style);
  return (
    <div className="space-y-3">
      <p className="font-medium">{{ line: "Linie", rect: "Rechteck", ellipse: "Ellipse" }[el.shape]}</p>
      {el.shape !== "line" && (
        <div className="grid grid-cols-2 items-end gap-2">
          <label className="flex items-center gap-2 pb-1.5"><input type="checkbox" className="accent-accent" checked={!!el.fill} onChange={(e) => put((x) => { x.fill = e.target.checked ? x.stroke : null; })} />Gefüllt</label>
          {el.fill && <Color label="Füllung" value={el.fill} onChange={(v) => put((e) => { e.fill = v; }, "fill")} />}
        </div>
      )}
      {el.shape === "rect" && <FramePicker label="Rahmen" value={el.frame?.kind ?? "none"} extra={[{ value: "none", name: "Ohne", art: "none" }]} style={style} onPick={(v) => setShapeFrame(el.id, v)} />}
      {el.frame ? <OrnateFields frame={el.frame} onChange={(fn, key) => put((e) => fn(e.frame!), key)} /> : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Num label="Strichstärke" unit="mm" min={0} max={50} step={0.1} value={el.strokeWidth} onChange={(v) => put((e) => { e.strokeWidth = v; })} />
            <Color label="Strichfarbe" value={el.stroke} onChange={(v) => put((e) => { e.stroke = v; }, "stroke")} />
            {el.shape === "rect" && <Num label="Ecken" unit="mm" min={0} max={500} value={el.radius} onChange={(v) => put((e) => { e.radius = v; })} />}
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={el.dashed} onChange={(e) => put((x) => { x.dashed = e.target.checked; })} />Gestrichelt</label>
        </>
      )}
    </div>
  );
}

function OrnamentFields({ el }: { el: OrnamentElement }) {
  const put = (fn: (e: OrnamentElement) => void, key?: string) => edit([el.id], (e) => { if (e.type === "ornament") fn(e); }, key ? `${key}-${el.id}` : null);
  return (
    <div className="space-y-3">
      {el.art ? <p className="truncate font-medium" title={el.art.name}>{el.art.name}</p> : (
        <label className="block"><span className="label">Ornament</span>
          <select className="field" value={el.ornament} onChange={(e) => put((x) => { x.ornament = e.target.value; })}>{Object.entries(ORNAMENTS).map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}</select>
        </label>
      )}
      <Color label="Farbe" value={el.color} onChange={(v) => put((e) => { e.color = v; }, "color")} />
      <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={el.flip} onChange={(e) => put((x) => { x.flip = e.target.checked; })} />Gespiegelt</label>
    </div>
  );
}

export const ROLE_NAMES: Record<TextRole, string> = { overline: "Dachzeile", title: "Titel", subtitle: "Untertitel", body: "Fließtext", caption: "Bildtext" };
export function FontSelect({ value, onChange, label = "Schrift" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const custom = useEditor((s) => s.fonts);
  const known = FONTS.some((f) => f.family === value) || custom.some((f) => f.family === value);
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={value}>{value} (fehlt)</option>}
        {[...new Set(FONTS.map((f) => f.kind))].map((k) => <optgroup key={k} label={k}>{FONTS.filter((f) => f.kind === k).map((f) => <option key={f.family}>{f.family}</option>)}</optgroup>)}
        {custom.length > 0 && <optgroup label="Eigene">{custom.map((f) => <option key={f.id}>{f.family}</option>)}</optgroup>}
      </select>
    </label>
  );
}

function TextFields({ el, textRef }: { el: TextElement; textRef: RefObject<HTMLTextAreaElement | null> }) {
  useFontVersion();
  const put = (fn: (e: TextElement) => void, key?: string) => edit([el.id], (e) => { if (e.type === "text") fn(e); }, key ? `${key}-${el.id}` : null);
  const info = FONTS.find((f) => f.family === el.font);
  const metrics = browserMetrics(el.font, el.bold, el.italic);
  const over = metrics && layoutText(el, metrics).overflow;
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">Text</span>
        <textarea ref={textRef} className="field min-h-24" value={el.text} maxLength={5000} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") e.currentTarget.blur(); }} onChange={(e) => put((x) => { x.text = e.target.value; }, "text")} />
      </label>
      {over && <p role="alert" className="text-danger">Der Text passt nicht in den Rahmen.</p>}
      <label className="block">
        <span className="label">Rolle im Buchstil</span>
        <select className="field" value={el.role ?? ""} onChange={(e) => setRole(el.id, (e.target.value || null) as TextRole | null)}>
          <option value="">Ohne</option>
          {TEXT_ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
        </select>
      </label>
      <FontSelect value={el.font} onChange={(v) => put((x) => { x.font = v; })} />
      <div className="flex gap-1.5">
        <button className="btn font-bold" aria-pressed={el.bold} aria-label="Fett" disabled={!info?.bold} onClick={() => put((x) => { x.bold = !x.bold; })}>F</button>
        <button className="btn italic" aria-pressed={el.italic} aria-label="Kursiv" disabled={!info?.italic} onClick={() => put((x) => { x.italic = !x.italic; })}>K</button>
        <select className="field" aria-label="Ausrichtung" value={el.align} onChange={(e) => put((x) => { x.align = e.target.value as TextElement["align"]; })}><option value="left">Links</option><option value="center">Mitte</option><option value="right">Rechts</option></select>
        <select className="field" aria-label="Senkrechte Lage" value={el.valign} onChange={(e) => put((x) => { x.valign = e.target.value as TextElement["valign"]; })}><option value="top">Oben</option><option value="middle">Mittig</option><option value="bottom">Unten</option></select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Num label="Größe" unit="pt" min={4} max={400} value={el.sizePt} onChange={(v) => put((x) => { x.sizePt = v; })} />
        <Color label="Farbe" value={el.color} onChange={(v) => put((x) => { x.color = v; }, "color")} />
        <Num label="Zeilenhöhe" min={0.7} max={4} step={0.05} value={el.lineHeight} onChange={(v) => put((x) => { x.lineHeight = v; })} />
        <Num label="Laufweite" unit="em" min={-0.2} max={2} step={0.01} value={el.letterSpacing} onChange={(v) => put((x) => { x.letterSpacing = v; })} />
        <Num label="Absatzabstand" unit="Zeilen" min={0} max={5} step={0.1} value={el.paragraphSpacing} onChange={(v) => put((x) => { x.paragraphSpacing = v; })} />
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={el.hyphenate} onChange={(e) => put((x) => { x.hyphenate = e.target.checked; })} />Silbentrennung (Deutsch)</label>
    </div>
  );
}
