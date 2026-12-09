"use server";

/**
 * The files in a tenant's CMS (Statamic's asset container), for the image
 * picker (owner, 9 Dec 2026: "in de afbeeldingskiezer ook de bestanden van het
 * CMS laten zien, zodat je op één plek kiest").
 *
 * Most images in the adaptive blocks are links to files on the CMS host, not
 * uploads in the platform's asset library. The picker now lists both. Read
 * only: uploading still goes to the library (or into Statamic itself).
 */

import { requireTenantAction } from "@/lib/admin-auth/action-guard";
import { getTenantById } from "@/tenant/server";
import type { CmsAsset, CmsAssetsResult } from "./cms-assets-types";

type StatamicAsset = {
  id?: string; url?: string; permalink?: string; title?: string; basename?: string;
  alt?: string | null; width?: number | null; height?: number | null;
  is_image?: boolean; is_video?: boolean; extension?: string;
};

function kindOf(a: StatamicAsset): CmsAsset["kind"] {
  const ext = (a.extension ?? "").toLowerCase();
  if (a.is_image || ext === "svg" || ext === "webp" || ext === "avif") return "image";
  if (a.is_video || ["mp4", "webm", "mov", "ogv"].includes(ext)) return "video";
  return "other";
}

export async function listCmsAssetsAction(tenantId: string, query = ""): Promise<CmsAssetsResult> {
  await requireTenantAction(tenantId);
  const tenant = await getTenantById(tenantId);
  const base = tenant?.cms?.provider === "statamic" ? tenant.cms.statamicBaseUrl?.trim().replace(/\/+$/, "") : "";
  if (!base) return { available: false };

  const params = new URLSearchParams({ limit: "200", sort: "-last_modified" });
  const q = query.trim();
  if (q) params.set("filter[path:contains]", q);

  try {
    const res = await fetch(`${base}/api/assets/assets?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return { available: true, items: [], total: 0, error: `The CMS answered ${res.status}.` };
    const body = (await res.json()) as { data?: StatamicAsset[]; meta?: { total?: number } };
    const items = (body.data ?? []).map((a): CmsAsset => {
      const rel = a.url ?? "";
      const url = a.permalink ?? (rel.startsWith("http") ? rel : `${base}${rel.startsWith("/") ? "" : "/"}${rel}`);
      return {
        id:     a.id ?? url,
        url,
        title:  a.title ?? a.basename ?? url.split("/").pop() ?? "",
        alt:    a.alt ?? null,
        width:  typeof a.width === "number" ? Math.round(a.width) : null,
        height: typeof a.height === "number" ? Math.round(a.height) : null,
        kind:   kindOf(a),
      };
    });
    return { available: true, items, total: body.meta?.total ?? items.length };
  } catch (err) {
    return { available: true, items: [], total: 0, error: err instanceof Error ? err.message : "The CMS could not be reached." };
  }
}
