/** A file in the tenant's CMS, as the image picker shows it. */
export interface CmsAsset {
  id:       string;
  url:      string;
  title:    string;
  alt:      string | null;
  width:    number | null;
  height:   number | null;
  kind:     "image" | "video" | "other";
}

export type CmsAssetsResult =
  | { available: false }
  | { available: true; items: CmsAsset[]; total: number; error?: string };

