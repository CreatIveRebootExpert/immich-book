"use client";
import { FORMATS, PRINT_TEMPLATES } from "@/lib/book/presets";
import { printSchema } from "@/lib/book/schema";
import type { PrintSettings } from "@/lib/book/types";
import { CoverForm } from "./CoverForm";
import { Num } from "./editor/ui";

export function printErrors(p: PrintSettings): Partial<Record<keyof PrintSettings, string>> {
  const r = printSchema.safeParse(p);
  if (r.success) return {};
  return Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]));
}

export function PrintForm({ value, onChange, icc }: { value: PrintSettings; onChange: (p: PrintSettings) => void; icc: { id: string; name: string }[] }) {
  const errors = printErrors(value);
  const put = (o: Partial<PrintSettings>) => onChange({ ...value, ...o });
  const format = FORMATS.find((f) => f.width === value.width && f.height === value.height)?.id ?? "";
  const profileOf = (t: (typeof PRINT_TEMPLATES)[number]) => icc.find((i) => t.profile.test(i.name));
  const template = PRINT_TEMPLATES.find(({ value: { cover, ...t } }) => Object.entries(t).every(([k, v]) => value[k as keyof PrintSettings] === v) && !!value.cover && (["width", "height", "bleed", "safe", "gutter"] as const).every((k) => cover![k] === value.cover![k]));
  function applyTemplate(id: string) {
    const t = PRINT_TEMPLATES.find((x) => x.id === id);
    // Bundstärke und Rückentext gehören zum Buch, nicht zur Vorlage.
    if (t) put({ ...t.value, iccProfileId: profileOf(t)?.id ?? null, cover: t.value.cover && { ...t.value.cover, ...(value.cover && { spine: value.cover.spine, spineText: value.cover.spineText, spineColor: value.cover.spineColor }) } });
  }
  const num = (key: "width" | "height" | "bleed" | "safe" | "gutter" | "minGap" | "targetDpi" | "minDpi", label: string, unit: string, step = 1) => (
    <div>
      <Num label={label} unit={unit} step={step} value={value[key]} onChange={(v) => put({ [key]: v })} />
      {errors[key] && <p role="alert" className="mt-1 text-xs text-danger">{errors[key]}</p>}
    </div>
  );
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="label">Vorlage der Druckerei</span>
        <select className="field" value={template?.id ?? ""} onChange={(e) => applyTemplate(e.target.value)}>
          <option value="">{template ? "Eigene Angaben" : "Keine, eigene Angaben"}</option>
          {PRINT_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {template && <span className="mt-1 block text-xs text-muted">{template.note}</span>}
        {template && !profileOf(template) && <span role="alert" className="mt-1 block text-xs text-warn">Für diese Vorlage fehlt das Farbprofil {template.profileName}. Lade es in den Einstellungen hoch und wähle die Vorlage dann erneut.</span>}
      </label>
      <label className="block">
        <span className="label">Seitenformat</span>
        <select className="field" value={format} onChange={(e) => { const f = FORMATS.find((x) => x.id === e.target.value); if (f) put({ width: f.width, height: f.height }); }}>
          {!format && <option value="">Eigenes Format</option>}
          {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {num("width", "Breite", "mm")}
        {num("height", "Höhe", "mm")}
        {num("bleed", "Beschnitt", "mm", 0.5)}
        {num("safe", "Sicherheitsabstand", "mm", 0.5)}
        {num("gutter", "Falzzone", "mm", 0.5)}
        {num("minGap", "Mindestabstand", "mm", 0.5)}
        {num("targetDpi", "Zielauflösung", "dpi", 10)}
        {num("minDpi", "Warnung unter", "dpi", 10)}
        <label className="block">
          <span className="label">Seitenzahl teilbar durch</span>
          <select className="field" value={value.pageMultiple} onChange={(e) => put({ pageMultiple: Number(e.target.value) as 2 | 4 | 8 })}>
            {[2, 4, 8].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <CoverForm value={value} onChange={(cover) => put({ cover })} />
      {errors.cover && <p role="alert" className="text-xs text-danger">{errors.cover}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Farbraum des PDF</span>
          <select className="field" value={value.colorMode} onChange={(e) => put({ colorMode: e.target.value as "srgb" | "cmyk", iccProfileId: e.target.value === "cmyk" ? (value.iccProfileId ?? icc[0]?.id ?? null) : value.iccProfileId })}>
            <option value="srgb">sRGB</option>
            <option value="cmyk">CMYK</option>
          </select>
        </label>
        {value.colorMode === "cmyk" && (
          <label className="block">
            <span className="label">Farbprofil</span>
            <select className="field" value={value.iccProfileId ?? ""} onChange={(e) => put({ iccProfileId: e.target.value || null })}>
              <option value="">Bitte wählen</option>
              {icc.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            {!icc.length && <p className="mt-1 text-xs text-warn">Lade zuerst in den Einstellungen ein CMYK-Profil hoch.</p>}
          </label>
        )}
      </div>
    </div>
  );
}
