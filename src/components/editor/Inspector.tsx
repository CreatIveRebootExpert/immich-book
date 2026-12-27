"use client";
import type { RefObject } from "react";
import { effectiveDpi } from "@/lib/book/geometry";
import { NO_EFFECTS } from "@/lib/book/schema";
import type { Effects, PhotoElement, TextElement } from "@/lib/book/types";
import { browserMetrics } from "@/lib/fonts/browser";
import { FONTS } from "@/lib/fonts/catalog";
import { layoutText } from "@/lib/render/text";
import { useFontVersion } from "../render/PageLayer";
import { addFrame, addText, align, copy, distribute, duplicate, layer, paste, remove, spanSpread, toggleLock, type Align } from "./actions";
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
          <h2 className="font-semibold">Seite {page + 1}</h2>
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
              {one.type === "photo" ? <PhotoFields key={one.id} el={one} /> : <TextFields key={one.id} el={one} textRef={textRef} />}
              <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
                <Num label="Links" unit="mm" value={one.x} onChange={put("x")} />
                <Num label="Oben" unit="mm" value={one.y} onChange={put("y")} />
                <Num label="Breite" unit="mm" min={1} value={one.w} onChange={put("w")} />
                <Num label="Höhe" unit="mm" min={1} value={one.h} onChange={put("h")} />
                <Num label="Drehung" unit="°" min={-360} max={360} value={one.rotation} onChange={put("rotation")} />
              </div>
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
  if (!asset) return <p className="text-muted">Leerer Rahmen: Ziehe ein Foto hinein oder doppelklicke eines in der Liste.</p>;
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
        <button className="btn" onClick={() => put((e) => { e.crop = smartCrop(asset, e); })}>Automatisch</button>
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
      <div className="grid grid-cols-3 gap-2 border-t border-line pt-3">
        <Num label="Ecken" unit="mm" min={0} max={500} value={el.radius} onChange={(v) => put((e) => { e.radius = v; })} />
        <Num label="Rand" unit="mm" min={0} max={50} step={0.5} value={el.border.width} onChange={(v) => put((e) => { e.border.width = v; })} />
        <Color label="Randfarbe" value={el.border.color} onChange={(v) => put((e) => { e.border.color = v; }, "border")} />
      </div>
    </div>
  );
}

function TextFields({ el, textRef }: { el: TextElement; textRef: RefObject<HTMLTextAreaElement | null> }) {
  useFontVersion();
  const custom = useEditor((s) => s.fonts);
  const put = (fn: (e: TextElement) => void, key?: string) => edit([el.id], (e) => { if (e.type === "text") fn(e); }, key ? `${key}-${el.id}` : null);
  const info = FONTS.find((f) => f.family === el.font);
  const metrics = browserMetrics(el.font, el.bold, el.italic);
  const over = metrics && layoutText(el, metrics).overflow;
  const kinds = [...new Set(FONTS.map((f) => f.kind))];
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">Text</span>
        <textarea ref={textRef} className="field min-h-24" value={el.text} maxLength={5000} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") e.currentTarget.blur(); }} onChange={(e) => put((x) => { x.text = e.target.value; }, "text")} />
      </label>
      {over && <p role="alert" className="text-danger">Der Text passt nicht in den Rahmen.</p>}
      <label className="block">
        <span className="label">Schrift</span>
        <select className="field" value={el.font} onChange={(e) => put((x) => { x.font = e.target.value; })}>
          {!info && !custom.some((f) => f.family === el.font) && <option value={el.font}>{el.font} (fehlt)</option>}
          {kinds.map((k) => <optgroup key={k} label={k}>{FONTS.filter((f) => f.kind === k).map((f) => <option key={f.family}>{f.family}</option>)}</optgroup>)}
          {custom.length > 0 && <optgroup label="Eigene">{custom.map((f) => <option key={f.id}>{f.family}</option>)}</optgroup>}
        </select>
      </label>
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
      </div>
    </div>
  );
}
