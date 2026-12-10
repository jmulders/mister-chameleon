/**
 * ABM letters — HTML → A4 PDF with headless Chrome, the same self-hosted setup
 * as the demo importer (demo/site-render.ts: local Chrome in dev,
 * @sparticuz/chromium-min on Vercel). One browser per batch: launching costs
 * more than rendering a page.
 */

import "server-only";

import { launchBrowser } from "@/demo/site-render";

interface PdfPage {
  setContent(html: string, opts?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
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
  const browser = (await launchBrowser()) as unknown as PdfBrowser;
  try {
    return await work(async (html) => {
      const page = await browser.newPage();
      try {
        // Everything is inline (the QR is an inline SVG), so "load" is enough.
        await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
        return new Uint8Array(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
      } finally {
        await page.close();
      }
    });
  } finally {
    await browser.close();
  }
}

export async function letterHtmlToPdf(html: string): Promise<Uint8Array> {
  return withPdfRenderer((render) => render(html));
}
