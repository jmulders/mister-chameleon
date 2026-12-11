"use client";

/**
 * Letter text › The look: plain, the house style (logo, colour, fonts, footer)
 * or an own letterhead as background. Logo, colour and fonts default to the
 * Design settings. Server side: lib/abm/letters/letter-design.ts.
 */

import { useEffect, useState, useTransition } from "react";
import { loadAssetsForPickerAction } from "@/lib/assets/asset-picker-action";
import { uploadForPickerClient }      from "@/lib/assets/upload-for-picker-client";
import { AssetPickerModal }           from "@/components/admin/AssetPickerModal";
import {
  ADDRESS_ZONE_MM, DEFAULT_LETTER_STYLE, MAX_LETTERHEAD_BOTTOM, addressZoneIsEmpty, cleanColor, firstFamily, letterheadWarnings,
  readableOnWhite, resolveLetterStyle, type LetterStyle, type LetterStyleMode, type TenantBrand,
} from "@/lib/abm/letters/letter-design";
import { getLetterStyleAction, saveLetterStyleAction } from "../actions";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";
const LABEL = "block text-xs font-medium text-neutral-600 mb-1";
const BTN   = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
const BTN2  = "rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";

const MODES: { mode: LetterStyleMode; title: string; text: string }[] = [
  { mode: "plain",      title: "Plain",               text: "Black text, no logo." },
  { mode: "brand",      title: "Your house style",    text: "Logo, brand colour and fonts from Design." },
  { mode: "letterhead", title: "Your own letterhead", text: "An A4 image as background, the text on top." },
];

/** Check a letterhead in the browser: is the address window empty? null = could not tell. */
function checkZone(url: string): Promise<boolean | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = 420, h = 594;
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        resolve(addressZoneIsEmpty((fx, fy) => {
          const i = (Math.min(h - 1, Math.round(fy * h)) * w + Math.min(w - 1, Math.round(fx * w))) * 4;
          // Transparent counts as white paper.
          return data[i + 3] < 30 ? [255, 255, 255] : [data[i], data[i + 1], data[i + 2]];
        }));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** A small A4 sketch of the look: where logo, colour, footer and letterhead go. */
function Sketch({ style, brand }: { style: LetterStyle; brand: TenantBrand }) {
  const r = resolveLetterStyle(style, brand);
  const z = ADDRESS_ZONE_MM;
  const pct = (mm: number, of: number) => `${(mm / of) * 100}%`;
  return (
    <div className="relative aspect-[210/297] w-40 shrink-0 overflow-hidden rounded border border-neutral-300 bg-white shadow-sm" aria-hidden="true">
      {r.background && <img src={r.background} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      {r.logo && <img src={r.logo} alt="" className="absolute object-contain object-left" style={{ top: pct(15, 297), left: pct(20, 210), width: pct(60, 210), height: pct(18, 297) }} />}
      <div className="absolute border border-dashed border-rose-400/80 bg-rose-50/40" style={{ top: pct(z.top, 297), left: pct(z.left, 210), width: pct(z.right - z.left, 210), height: pct(z.bottom - z.top, 297) }}>
        <span className="absolute left-0.5 top-0.5 text-[7px] leading-none text-rose-500">address</span>
      </div>
      <div className="absolute" style={{ top: pct(108, 297), left: pct(25, 210), right: pct(20, 210) }}>
        <div className="h-1.5 w-3/4 rounded-sm" style={{ background: r.accent }} />
        {r.mode === "brand" && <div className="mt-1 h-[2px] w-4" style={{ background: r.accent }} />}
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="mt-1 h-[3px] rounded-sm bg-neutral-300" style={{ width: `${90 - i * 7}%` }} />)}
      </div>
      <div className="absolute rounded-sm" style={{ bottom: pct(30 + r.liftMm, 297), right: pct(20, 210), width: pct(42, 210), height: pct(42, 297), border: r.mode === "brand" ? `1px solid ${r.accent}` : "1px solid #d4d4d4" }} />
      <div className="absolute h-[3px] rounded-sm bg-neutral-200" style={{ bottom: pct(12 + r.liftMm, 297), left: pct(25, 210), right: pct(20, 210) }} />
      {r.footer && <div className="absolute h-px" style={{ bottom: pct(25, 297), left: pct(25, 210), right: pct(20, 210), background: r.accent }} />}
    </div>
  );
}

export function LetterLook({ tenantId }: { tenantId: string }) {
  const [style, setStyle] = useState<LetterStyle | null>(null);
  const [brand, setBrand] = useState<TenantBrand>({ logoUrl: "", color: "", bodyFont: "", headingFont: "" });
  const [msg, setMsg]     = useState<{ ok: boolean; text: string } | null>(null);
  const [zone, setZone]   = useState<boolean | null | "checking">(null);
  const [size, setSize]   = useState<{ w: number | null; h: number | null } | null>(null);
  const [pending, start]  = useTransition();

  useEffect(() => {
    let live = true;
    getLetterStyleAction(tenantId).then((r) => { if (live) { setStyle(r.style); setBrand(r.brand); } })
      .catch(() => { if (live) setStyle({ ...DEFAULT_LETTER_STYLE }); });
    return () => { live = false; };
  }, [tenantId]);

  const url = style?.mode === "letterhead" ? style.letterheadUrl : "";
  useEffect(() => {
    if (!url) { setZone(null); return; }
    let live = true;
    setZone("checking");
    checkZone(url).then((z) => { if (live) setZone(z); });
    return () => { live = false; };
  }, [url]);

  if (!style) return <p className="text-xs text-neutral-400">Loading…</p>;
  const set = <K extends keyof LetterStyle>(k: K, v: LetterStyle[K]) => { setStyle({ ...style, [k]: v }); setMsg(null); };

  const brandColorOk = readableOnWhite(brand.color);
  const ownColor = cleanColor(style.color);
  const body = firstFamily(brand.bodyFont), head = firstFamily(brand.headingFont);
  const siteFonts = [...new Set([head, body].filter(Boolean))].join(" and ");
  const logo = style.logoUrl || brand.logoUrl;
  const warnings = size ? letterheadWarnings(size.w, size.h) : [];

  function save() {
    if (!style) return;
    start(async () => {
      const res = await saveLetterStyleAction(tenantId, style);
      if (res.ok) setStyle(res.style);
      setMsg(res.ok ? { ok: true, text: "Saved. Check it with Preview a letter, or a free test letter under Sending." } : { ok: false, text: "Save failed." });
    });
  }

  return (
    <div className="space-y-4" data-testid="letters-look">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <label key={m.mode} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm ${style.mode === m.mode ? "border-indigo-500 bg-indigo-50/60" : "border-neutral-200 hover:border-neutral-300"}`}>
            <input type="radio" name="letter-look" checked={style.mode === m.mode} onChange={() => set("mode", m.mode)} className="mt-0.5" />
            <span><span className="block font-medium text-neutral-900">{m.title}</span><span className="text-xs text-neutral-500">{m.text}</span></span>
          </label>
        ))}
      </div>

      {style.mode !== "plain" && (
        <div className="flex flex-col gap-5 sm:flex-row">
          <Sketch style={style} brand={brand} />
          <div className="min-w-0 flex-1 space-y-4">
            {style.mode === "brand" && (
              <>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-neutral-700">
                    <input type="checkbox" checked={style.showLogo} onChange={(e) => set("showLogo", e.target.checked)} className="h-4 w-4 rounded border-neutral-300" />
                    Logo top left
                  </label>
                  {style.showLogo && (
                    <div className="flex flex-wrap items-center gap-3 pl-6">
                      {logo
                        ? <img src={logo} alt="" className="h-10 max-w-[10rem] rounded border border-neutral-200 bg-white object-contain p-1" />
                        : <span className="text-xs text-amber-700">No logo under Design › Branding yet.</span>}
                      <AssetPickerModal
                        tenantId={tenantId} mode="image" loadAssets={loadAssetsForPickerAction} uploadAsset={uploadForPickerClient}
                        currentUrl={style.logoUrl || undefined}
                        onSelect={(a) => set("logoUrl", a.publicUrl)}
                        trigger={<button type="button" className={BTN2}>{style.logoUrl ? "Other logo…" : "Use another logo…"}</button>}
                      />
                      {style.logoUrl && <button type="button" onClick={() => set("logoUrl", "")} className="text-xs text-neutral-500 hover:text-neutral-900">Use the Design logo</button>}
                    </div>
                  )}
                </div>
              </>
            )}

            <div>
              <label className={LABEL}>Colour of the headline{style.mode === "brand" ? ", the line and the QR frame" : ""}</label>
              <div className="flex flex-wrap items-center gap-3">
                <input type="color" value={ownColor || (style.mode === "brand" && brandColorOk ? brand.color : "#1a1a1a")} onChange={(e) => set("color", e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-neutral-300" aria-label="Colour" />
                {ownColor ? (
                  <>
                    <span className="font-mono text-xs text-neutral-600">{ownColor}</span>
                    <button type="button" onClick={() => set("color", "")} className="text-xs text-neutral-500 hover:text-neutral-900">{style.mode === "brand" ? "Use the brand colour" : "Back to black"}</button>
                  </>
                ) : (
                  <span className="text-xs text-neutral-500">
                    {style.mode === "letterhead" ? "Black." : brand.color ? (brandColorOk ? `Your brand colour (${brand.color}).` : `Black: your brand colour ${brand.color} is too light to read on paper.`) : "Black: no brand colour under Design."}
                  </span>
                )}
              </div>
              {ownColor && !readableOnWhite(ownColor) && <p className="mt-1 text-xs text-amber-700">This colour is light: text in it is hard to read on white paper.</p>}
            </div>

            <div className="max-w-xs">
              <label className={LABEL}>Font</label>
              <select className={INPUT} value={style.font} onChange={(e) => set("font", e.target.value as LetterStyle["font"])}>
                <option value="site">{siteFonts ? `Like your site (${siteFonts})` : "Like your site"}</option>
                <option value="sans">Sans (Helvetica)</option>
                <option value="serif">Serif (Georgia)</option>
              </select>
              {style.font === "site" && !siteFonts && <p className="mt-1 text-xs text-neutral-500">No web font under Design, so this is Helvetica.</p>}
            </div>

            {style.mode === "brand" && (
              <div>
                <label className={LABEL}>Footer (optional, a line at the bottom)</label>
                <input className={INPUT} value={style.footer} maxLength={300} onChange={(e) => set("footer", e.target.value)} placeholder="Acme BV · KvK 12345678 · 020 123 45 67 · acme.nl" />
              </div>
            )}

            {style.mode === "letterhead" && (
              <div className="space-y-2">
                <p className="text-xs text-neutral-600">
                  An A4 portrait image (PNG or JPG), ideally 2480 × 3508 pixels (300 dpi). Keep the area marked <span className="text-rose-600">address</span> free:
                  Print.one prints the address and the postage there, and it shows through the envelope window.
                  Your sender details may be on the letterhead; then leave Sender empty under On every letter.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <AssetPickerModal
                    tenantId={tenantId} mode="image" loadAssets={loadAssetsForPickerAction} uploadAsset={uploadForPickerClient}
                    currentUrl={style.letterheadUrl || undefined}
                    onSelect={(a) => { set("letterheadUrl", a.publicUrl); setSize({ w: a.width, h: a.height }); }}
                    trigger={<button type="button" className={BTN2}>{style.letterheadUrl ? "Other letterhead…" : "Choose or upload a letterhead…"}</button>}
                  />
                  {style.letterheadUrl && <button type="button" onClick={() => { set("letterheadUrl", ""); setSize(null); }} className="text-xs text-neutral-500 hover:text-neutral-900">Remove</button>}
                </div>
                <div className="max-w-xs">
                  <label className={LABEL}>Space your letterhead uses at the bottom (mm)</label>
                  <input type="number" min={0} max={MAX_LETTERHEAD_BOTTOM} className={INPUT} value={style.letterheadBottom}
                    onChange={(e) => set("letterheadBottom", Math.max(0, Math.min(MAX_LETTERHEAD_BOTTOM, Number(e.target.value) || 0)))} />
                  <p className="mt-1 text-xs text-neutral-500">The QR code and the privacy line move up by this much, so they stay above a footer on your letterhead. 0 = no footer.</p>
                </div>
                {style.letterheadUrl && (
                  <ul className="space-y-1 text-xs">
                    {zone === "checking" && <li className="text-neutral-500">Checking the address area…</li>}
                    {zone === true && <li className="text-emerald-700">The address area is free.</li>}
                    {zone === false && <li className="text-red-600">There is something in the address area. Move it, or the address is printed over it.</li>}
                    {zone === null && <li className="text-neutral-500">Could not check the address area automatically. Look at the sketch.</li>}
                    {warnings.map((w) => <li key={w} className="text-amber-700">{w}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={pending || (style.mode === "letterhead" && !style.letterheadUrl)} className={BTN}>{pending ? "Saving…" : "Save the look"}</button>
        {style.mode === "letterhead" && !style.letterheadUrl && <span className="text-xs text-neutral-500">Choose a letterhead first.</span>}
        {msg && <span className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
