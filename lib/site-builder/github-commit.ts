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
  /** Repo path → UTF-8 text. */
  readonly files:   Readonly<Record<string, string>>;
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
    const tree = await call<{ sha: string }>(`/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        base_tree: base.tree.sha,
        tree: entries.map(([path, content]) => ({ path, mode: "100644", type: "blob", content })),
      }),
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
