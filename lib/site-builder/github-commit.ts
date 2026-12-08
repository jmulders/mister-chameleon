/**
 * lib/site-builder/github-commit.ts
 *
 * Writes many files to a branch of a GitHub repo in ONE commit, through the
 * Git Data API (ref → base tree → new tree → commit → move the ref). The seed
 * writes file by file through the Contents API, one commit each; a sitemap of
 * thirty pages would be thirty commits and as many Ploi builds when the app
 * deploys on push.
 */

export interface CommitFilesInput {
  readonly token:   string;
  readonly owner:   string;
  readonly repo:    string;
  readonly branch?: string;
  /** Repo path → UTF-8 text, or `{ base64 }` for a binary file (an image). */
  readonly files:   Readonly<Record<string, string | { base64: string }>>;
  readonly message: string;
}

export type CommitFilesResult =
  | { ok: true; sha: string; url: string; files: number }
  | { ok: false; error: string };

export async function commitFilesToRepo(input: CommitFilesInput): Promise<CommitFilesResult> {
  const branch = input.branch ?? "main";
  const api = `https://api.github.com/repos/${input.owner}/${input.repo}`;
  const headers = {
    Authorization: `Bearer ${input.token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
  const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(`${api}${path}`, { ...init, headers, cache: "no-store" });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`GitHub ${init?.method ?? "GET"} ${path}: ${res.status} ${body.slice(0, 200)}`);
    }
    return res.json() as Promise<T>;
  };

  const entries = Object.entries(input.files);
  if (entries.length === 0) return { ok: false, error: "Nothing to commit." };
  try {
    const ref = await call<{ object: { sha: string } }>(`/git/ref/heads/${encodeURIComponent(branch)}`);
    const base = await call<{ tree: { sha: string } }>(`/git/commits/${ref.object.sha}`);
    // Text goes inline in the tree; a binary file becomes a blob first.
    const treeEntries = [];
    for (const [path, content] of entries) {
      if (typeof content === "string") {
        treeEntries.push({ path, mode: "100644", type: "blob", content });
      } else {
        const blob = await call<{ sha: string }>(`/git/blobs`, {
          method: "POST", body: JSON.stringify({ content: content.base64, encoding: "base64" }),
        });
        treeEntries.push({ path, mode: "100644", type: "blob", sha: blob.sha });
      }
    }
    const tree = await call<{ sha: string }>(`/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: base.tree.sha, tree: treeEntries }),
    });
    const commit = await call<{ sha: string; html_url: string }>(`/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message: input.message, tree: tree.sha, parents: [ref.object.sha] }),
    });
    await call(`/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: commit.sha, force: false }),
    });
    return { ok: true, sha: commit.sha, url: commit.html_url, files: entries.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Every file path on a branch (one recursive tree read). Null when it cannot be read. */
export async function listRepoPaths(input: { token: string; owner: string; repo: string; branch?: string }): Promise<Set<string> | null> {
  const branch = input.branch ?? "main";
  try {
    const res = await fetch(
      `https://api.github.com/repos/${input.owner}/${input.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers: { Authorization: `Bearer ${input.token}`, Accept: "application/vnd.github+json" }, cache: "no-store" },
    );
    if (!res.ok) return null;
    const body = await res.json() as { tree?: { path: string; type: string }[]; truncated?: boolean };
    if (body.truncated) return null;
    return new Set((body.tree ?? []).filter((e) => e.type === "blob").map((e) => e.path));
  } catch {
    return null;
  }
}

/**
 * The files plus a copy under seed/ for every one that has a counterpart there.
 * An older tenant's container copies seed/content over content/ on every
 * build (Frissel demo), so a file written to content/ alone reverts to the
 * seed's version on the next deploy.
 */
export function withSeedMirror<T>(files: Readonly<Record<string, T>>, repoPaths: Set<string> | null): Record<string, T> {
  const out: Record<string, T> = { ...files };
  if (!repoPaths) return out;
  for (const [path, content] of Object.entries(files)) {
    if (!path.startsWith("content/") && !path.startsWith("public/")) continue;
    const seedPath = `seed/${path}`;
    if (repoPaths.has(seedPath)) out[seedPath] = content;
  }
  return out;
}
