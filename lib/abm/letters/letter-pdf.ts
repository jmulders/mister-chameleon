/**
 * ABM letters — HTML → A4 PDF with headless Chrome, the same self-hosted setup
 * as the demo importer (demo/site-render.ts: local Chrome in dev,
 * @sparticuz/chromium-min on Vercel). One browser per batch: launching costs
 * more than rendering a page.
 */

import "server-only";

import { launchBrowser } from "@/demo/site-render";
import { logger } from "@/lib/logger";

/** A PDF that could not be made, with the phase: Chrome did not start, or the page did not render. */
export class LetterPdfError extends Error {
  constructor(readonly phase: "launch" | "render", detail: string) {
    super(`${phase === "launch" ? "Chrome did not start" : "The letters did not render"}: ${detail}`.slice(0, 400));
    this.name = "LetterPdfError";
  }
}

interface PdfPage {
  setContent(html: string, opts?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  evaluate(fn: () => unknown): Promise<unknown>;
  pdf(opts?: Record<string, unknown>): Promise<Uint8Array>;
  close(): Promise<void>;
}
interface PdfBrowser {
  newPage(): Promise<PdfPage>;
  close(): Promise<void>;
}

export type RenderPdf = (html: string) => Promise<Uint8Array>;

/** Run `work` with a PDF renderer that reuses one browser, and always close it. */
export async function withPdfRenderer<T>(work: (render: RenderPdf) => Promise<T>): Promise<T> {
  let browser: PdfBrowser;
  try {
    browser = (await launchBrowser()) as unknown as PdfBrowser;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    logger.error("[abm-letters] Chrome did not start for a letter PDF", { detail });
    throw new LetterPdfError("launch", detail);
  }
  try {
    return await work(async (html) => {
      const page = await browser.newPage();
      try {
        // The QR is inline; a logo, a letterhead and web fonts load from the
        // network (letter-design.ts), so wait until it is quiet and the fonts are in.
        await page.setContent(html, { waitUntil: "networkidle0", timeout: 25_000 });
        await page.evaluate(() => (document as unknown as { fonts?: { ready?: Promise<unknown> } }).fonts?.ready).catch(() => undefined);
        return new Uint8Array(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        logger.error("[abm-letters] letter PDF did not render", { detail });
        throw new LetterPdfError("render", detail);
      } finally {
        await page.close().catch(() => undefined);
      }
    });
  } finally {
    await browser.close().catch(() => undefined);
  }
}

export async function letterHtmlToPdf(html: string): Promise<Uint8Array> {
  return withPdfRenderer((render) => render(html));
}
