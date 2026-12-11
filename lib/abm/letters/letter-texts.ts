/**
 * ABM letters — the letter texts per lead (fase 2): store for the variants and
 * the letter settings (migration 206), the rule match per lead, and rendering
 * one letter to HTML.
 *
 * The match uses the same decision context and evaluator as the site and the
 * adaptive email (lib/email/adaptive-email.ts): a cost-safe synthetic request,
 * firmographics seeded from the lead, no IP lookup. So a variant condition such
 * as "industry contains logistics" means the same here as in a rule.
 */

import "server-only";

import QRCode from "qrcode";
import { getDb }  from "@/data/db";
import { logger } from "@/lib/logger";
import { buildDecisionContext } from "@/decision/context/build-decision-context";
import { evaluateCondition, type RuleCondition } from "@/decision/rules/stored-rule";
import type { EnrichmentOutput } from "@/enrichment/types";
import type { AbmLead } from "../abm-store";
import { loadLetterContext } from "./campaign-store";
import { addressLines, type CampaignLetter, type CampaignLetters } from "./letter-core";
import {
  DEFAULT_LETTER, selectLetterVariant, letterTextsFor, privacyLine, renderLetterHtml, renderLetterBatchHtml, letterDate,
  type LetterVariant, type LetterSettings, type LetterTexts, type LetterPage,
} from "./letter-template";
import {
  DEFAULT_LETTER_STYLE, letterStyleFromRow, resolveLetterStyle, tenantBrandOf,
  type LetterStyle, type ResolvedLetterStyle, type TenantBrand,
} from "./letter-design";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return getDb() as any; }

function warn(what: string, err: unknown): void {
  logger.warn(`[abm-letters] ${what}`, { err: err instanceof Error ? err.message : String(err) });
}

// ── Variants ─────────────────────────────────────────────────────────────────

function mapVariant(r: Record<string, unknown>): LetterVariant {
  return {
    id:         String(r.id),
    campaignId: (r.campaign_id as string | null) ?? null,
    label:      String(r.label ?? ""),
    priority:   typeof r.priority === "number" ? r.priority : 100,
    condition:  (r.condition as RuleCondition | null) ?? null,
    headline:   String(r.headline ?? ""),
    salutation: String(r.salutation ?? ""),
    body:       String(r.body ?? ""),
    closing:    String(r.closing ?? ""),
    qrCaption:  String(r.qr_caption ?? ""),
  };
}

/** All variants of the tenant (for every campaign and per campaign). */
export async function listLetterVariants(tenantId: string): Promise<LetterVariant[]> {
  try {
    const { data, error } = await db().from("abm_letter_variants").select("*")
      .eq("tenant_id", tenantId).order("priority", { ascending: true });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapVariant);
  } catch (err) { warn("listLetterVariants failed", err); return []; }
}

export type LetterVariantInput = Omit<LetterVariant, "id"> & { id?: string };

export async function saveLetterVariant(tenantId: string, v: LetterVariantInput): Promise<LetterVariant | null> {
  const row = {
    tenant_id:   tenantId,
    campaign_id: v.campaignId,
    label:       v.label.trim() || "Variant",
    priority:    Math.max(0, Math.min(1_000_000, Math.round(v.priority))),
    condition:   v.condition,
    headline:    v.headline,
    salutation:  v.salutation,
    body:        v.body,
    closing:     v.closing,
    qr_caption:  v.qrCaption,
    updated_at:  new Date().toISOString(),
  };
  try {
    // A campaign id must be this tenant's.
    if (v.campaignId) {
      const { data: own } = await db().from("abm_campaigns").select("id").eq("tenant_id", tenantId).eq("id", v.campaignId).maybeSingle();
      if (!own) return null;
    }
    const { data, error } = v.id
      ? await db().from("abm_letter_variants").update(row).eq("tenant_id", tenantId).eq("id", v.id).select("*").maybeSingle()
      : await db().from("abm_letter_variants").insert(row).select("*").maybeSingle();
    if (error || !data) { warn("saveLetterVariant failed", error?.message); return null; }
    return mapVariant(data);
  } catch (err) { warn("saveLetterVariant threw", err); return null; }
}

export async function deleteLetterVariant(tenantId: string, id: string): Promise<boolean> {
  try {
    const { data, error } = await db().from("abm_letter_variants").delete().eq("tenant_id", tenantId).eq("id", id).select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch (err) { warn("deleteLetterVariant failed", err); return false; }
}

// ── Settings ─────────────────────────────────────────────────────────────────

export const EMPTY_LETTER_SETTINGS: LetterSettings = { sender: "", signature: "", dataSource: "", optOut: "" };

export async function getLetterSettings(tenantId: string): Promise<LetterSettings> {
  try {
    const { data, error } = await db().from("abm_settings")
      .select("letter_sender, letter_signature, letter_data_source, letter_opt_out")
      .eq("tenant_id", tenantId).maybeSingle();
    if (error || !data) return { ...EMPTY_LETTER_SETTINGS };
    return {
      sender:     String(data.letter_sender ?? ""),
      signature:  String(data.letter_signature ?? ""),
      dataSource: String(data.letter_data_source ?? ""),
      optOut:     String(data.letter_opt_out ?? ""),
    };
  } catch { return { ...EMPTY_LETTER_SETTINGS }; }
}

export async function saveLetterSettings(tenantId: string, s: LetterSettings): Promise<boolean> {
  try {
    const { error } = await db().from("abm_settings").upsert({
      tenant_id:          tenantId,
      letter_sender:      s.sender.trim() || null,
      letter_signature:   s.signature.trim() || null,
      letter_data_source: s.dataSource.trim() || null,
      letter_opt_out:     s.optOut.trim() || null,
      updated_at:         new Date().toISOString(),
    }, { onConflict: "tenant_id" });
    return !error;
  } catch (err) { warn("saveLetterSettings failed", err); return false; }
}

// ── Look (migration 216) ─────────────────────────────────────────────────────

/** The letter's look as stored; the default (plain) before migration 216 or when unset. */
export async function getLetterStyle(tenantId: string): Promise<LetterStyle> {
  try {
    const { data, error } = await db().from("abm_settings").select("letter_style").eq("tenant_id", tenantId).maybeSingle();
    if (error || !data) return { ...DEFAULT_LETTER_STYLE };
    return letterStyleFromRow(data.letter_style);
  } catch { return { ...DEFAULT_LETTER_STYLE }; }
}

export async function saveLetterStyle(tenantId: string, style: LetterStyle): Promise<boolean> {
  try {
    const { error } = await db().from("abm_settings").upsert(
      { tenant_id: tenantId, letter_style: letterStyleFromRow(style), updated_at: new Date().toISOString() }, { onConflict: "tenant_id" });
    if (error) warn("saveLetterStyle failed", error);
    return !error;
  } catch (err) { warn("saveLetterStyle failed", err); return false; }
}

/** Logo, colour and fonts from the tenant's Design settings. */
export async function getTenantBrand(tenantId: string): Promise<TenantBrand> {
  try {
    const { getTenantById } = await import("@/tenant/server");
    return tenantBrandOf(await getTenantById(tenantId));
  } catch { return tenantBrandOf(null); }
}

/** The look the letters are drawn with. */
export async function getResolvedLetterStyle(tenantId: string): Promise<ResolvedLetterStyle> {
  const [style, brand] = await Promise.all([getLetterStyle(tenantId), getTenantBrand(tenantId)]);
  return resolveLetterStyle(style, brand);
}

// ── Match per lead ───────────────────────────────────────────────────────────

/** The rule evaluator for one lead: the same context the adaptive email builds. */
async function matcherFor(tenantId: string, lead: AbmLead, campaignId: string): Promise<(c: RuleCondition) => boolean> {
  // The letter before this one (not this campaign's own), so a follow-up
  // letter's variant can say "you scanned our last letter" or the opposite.
  const previous = await loadLetterContext(tenantId, lead.id, campaignId);
  const seed: Partial<EnrichmentOutput> = { isKnownLead: true, ...(previous ?? {}) };
  if (lead.profile.company)     seed.companyName     = lead.profile.company;
  if (lead.profile.industry)    seed.companyIndustry = lead.profile.industry;
  if (lead.profile.companySize) seed.companySize     = lead.profile.companySize;
  try {
    const request = new Request(`https://${tenantId}.letter.local/letter`, { headers: { "user-agent": "mc-letter" } });
    const ctx = await buildDecisionContext({
      request,
      tenantId,
      templateKey:    "letter",
      pageType:       "letter",
      email:          lead.profile.email ?? null,
      sessionId:      `letter:${lead.id}`,
      seedEnrichment: seed,
    });
    return (c) => evaluateCondition(c, ctx);
  } catch (err) {
    warn("letter context failed, only unconditional variants match", err);
    return () => false;
  }
}

/** Run `fn` over items with at most `n` at a time (the context build does I/O). */
async function mapLimit<T, R>(items: readonly T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

/** The texts of every letter that may go out, by recipient id. */
export async function letterTextsForCampaign(
  tenantId: string, data: CampaignLetters, variants?: LetterVariant[],
): Promise<Map<string, LetterTexts>> {
  const all = variants ?? await listLetterVariants(tenantId);
  const usable = all.filter((v) => v.campaignId === null || v.campaignId === data.campaign.id);
  const needsRules = usable.some((v) => v.condition);
  const ready = data.letters.filter((l) => !l.skip && l.lead && l.links);
  const out = new Map<string, LetterTexts>();
  await mapLimit(ready, 4, async (l) => {
    const matches = needsRules ? await matcherFor(tenantId, l.lead!, data.campaign.id) : () => false;
    const variant = usable.length ? selectLetterVariant(usable, data.campaign.id, matches) : DEFAULT_LETTER;
    out.set(l.recipient.id, letterTextsFor(variant, l.lead!.profile, l.links!));
  });
  return out;
}

/** One letter as a full HTML page (preview, and the source of the PDF). */
export async function renderLetter(
  tenantId: string, data: CampaignLetters, letter: CampaignLetter,
  opts: { variants?: LetterVariant[]; settings?: LetterSettings; texts?: LetterTexts; style?: ResolvedLetterStyle } = {},
): Promise<string> {
  const lead = letter.lead!;
  const settings = opts.settings ?? await getLetterSettings(tenantId);
  const style = opts.style ?? await getResolvedLetterStyle(tenantId);
  const texts = opts.texts
    ?? (await letterTextsForCampaign(tenantId, { ...data, letters: [letter] }, opts.variants)).get(letter.recipient.id)
    ?? letterTextsFor(DEFAULT_LETTER, lead.profile, letter.links!);
  return renderLetterHtml(await letterPageFor(letter, texts, settings, style));
}

/** The page data of one letter: address, texts, QR code, date. */
async function letterPageFor(letter: CampaignLetter, texts: LetterTexts, settings: LetterSettings, style: ResolvedLetterStyle): Promise<LetterPage> {
  const lead = letter.lead!;
  const qrSvg = await QRCode.toString(letter.links!.purl, { errorCorrectionLevel: "M", margin: 2, type: "svg" });
  return {
    addressLines: addressLines(lead.profile, letter.address!),
    texts,
    settings,
    privacy: privacyLine(settings, lead.profile),
    qrSvg,
    date: letterDate(),
    style,
  };
}

/**
 * Many letters of a campaign as one HTML document, one A4 page each, for the
 * print-ready PDF. `texts` comes from letterTextsForCampaign (one rule pass).
 */
export async function renderLetterBatch(
  tenantId: string, data: CampaignLetters, letters: readonly CampaignLetter[], texts: ReadonlyMap<string, LetterTexts>,
): Promise<string> {
  const [settings, style] = await Promise.all([getLetterSettings(tenantId), getResolvedLetterStyle(tenantId)]);
  const pages: LetterPage[] = [];
  for (const l of letters) {
    const t = texts.get(l.recipient.id) ?? letterTextsFor(DEFAULT_LETTER, l.lead!.profile, l.links!);
    pages.push(await letterPageFor(l, t, settings, style));
  }
  return renderLetterBatchHtml(pages, `Brieven ${data.campaign.name}`);
}
