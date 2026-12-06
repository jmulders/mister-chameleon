/**
 * The cms-content overlay restores what the CP changed, not its whole snapshot.
 *
 * Runs the real build commands against real git repositories. The Frissel demo
 * (6 Dec 2026): one CP save on the template's content, then every content
 * commit to main lost to that snapshot on the next deploy.
 */

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

import { buildContentOverlayCommands } from "../../lib/provisioning/cms-provisioner.ts";

let root = "";
/**
 * The environment every git call here runs in.
 *
 * Every GIT_* variable from the parent is dropped. A git hook sets GIT_DIR (and
 * friends) for its children: when this suite ran from the pre-push hook, the
 * inherited GIT_DIR pointed every command below at the real repository, and
 * the "template" commits landed on the branch being pushed. The ceiling keeps
 * git from walking up out of the temp directory, and a throwaway HOME keeps the
 * overlay's `git config --global` off the real one.
 */
const env = (): NodeJS.ProcessEnv => {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  return {
    ...clean,
    NODE_ENV: process.env.NODE_ENV,
    HOME: join(root, "home"),
    GIT_CEILING_DIRECTORIES: root,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test",
    GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test",
    STATAMIC_GIT_SSH_KEY: "",
  };
};
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, env: env(), stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

/** Refuse to go on unless git in `dir` really is the repository in `dir`. */
function assertIsolated(dir: string) {
  const gitDir = git(dir, "rev-parse", "--absolute-git-dir");
  assert.ok(gitDir.startsWith(root), `git escaped the temp directory: ${gitDir}`);
}
const put = (dir: string, path: string, body: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), body);
};
const read = (dir: string, path: string) =>
  existsSync(join(dir, path)) ? readFileSync(join(dir, path), "utf8") : null;

let n = 0;
/** A bare "GitHub" repo with a main branch holding `files`. */
function origin(files: Record<string, string>): string {
  const bare = join(root, `origin-${++n}.git`);
  git(root, "init", "-q", "--bare", "-b", "main", bare);
  const work = join(root, `seed-${n}`);
  git(root, "clone", "-q", bare, work);
  assertIsolated(work);
  for (const [p, b] of Object.entries(files)) put(work, p, b);
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "template");
  git(work, "push", "-q", "origin", "HEAD:main");
  return bare;
}

/** A container: a fresh clone of main, as a build starts from. */
function deployClone(bare: string): string {
  const dir = join(root, `deploy-${++n}`);
  git(root, "clone", "-q", "-b", "main", bare, dir);
  assertIsolated(dir);
  return dir;
}

/** The CP saves: it commits on top of the deployed commit and force-pushes cms-content. */
function cpSave(container: string, edit: (dir: string) => void) {
  edit(container);
  git(container, "add", "-A", "content");
  git(container, "commit", "-q", "-m", "Content saved");
  git(container, "push", "-q", "--force", "origin", "HEAD:refs/heads/cms-content");
}

/** A PR merged to main. */
function mainCommit(bare: string, edit: (dir: string) => void) {
  const dir = join(root, `pr-${++n}`);
  git(root, "clone", "-q", "-b", "main", bare, dir);
  assertIsolated(dir);
  edit(dir);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "PR");
  git(dir, "push", "-q", "origin", "HEAD:main");
}

/** Run the overlay exactly as the build does: each command on its own, under sh. */
function runOverlay(dir: string) {
  for (const cmd of buildContentOverlayCommands({ repoOwner: "acme", repoName: "cms" })) {
    execFileSync("sh", ["-c", cmd], { cwd: dir, env: env(), stdio: "ignore" });
  }
}

before(() => {
  // realpath: on macOS the temp dir is a symlink, and git reports the real path.
  root = realpathSync(mkdtempSync(join(tmpdir(), "mc-overlay-")));
  mkdirSync(join(root, "home"));
});
after(() => { rmSync(root, { recursive: true, force: true }); });

describe("cms-content overlay: only what the CP changed", () => {
  it("keeps content merged to main after the CP's last save", () => {
    const bare = origin({
      "content/pages/home.md":  "template home",
      "content/pages/about.md": "template about",
      "content/pages/old.md":   "template old",
    });
    // The CP edits one page on the template's content.
    cpSave(deployClone(bare), (d) => put(d, "content/pages/about.md", "edited in the CP"));
    // Later, real content lands in main: a changed page, a new one, a removed one.
    mainCommit(bare, (d) => {
      put(d, "content/pages/home.md", "Frissel home");
      put(d, "content/pages/cases.md", "Frissel cases");
      rmSync(join(d, "content/pages/old.md"));
    });

    const next = deployClone(bare);
    runOverlay(next);

    assert.equal(read(next, "content/pages/home.md"),  "Frissel home",     "main's newer page must win over the old snapshot");
    assert.equal(read(next, "content/pages/cases.md"), "Frissel cases");
    assert.equal(read(next, "content/pages/old.md"),   null,               "a page main removed must stay removed");
    assert.equal(read(next, "content/pages/about.md"), "edited in the CP", "the CP's own edit must survive the deploy");
  });

  it("keeps a deletion made in the CP", () => {
    const bare = origin({ "content/pages/a.md": "a", "content/pages/b.md": "b" });
    cpSave(deployClone(bare), (d) => rmSync(join(d, "content/pages/b.md")));
    const next = deployClone(bare);
    runOverlay(next);
    assert.equal(read(next, "content/pages/a.md"), "a");
    assert.equal(read(next, "content/pages/b.md"), null);
  });

  it("lets the CP win when both sides changed the same file", () => {
    const bare = origin({ "content/pages/a.md": "template" });
    cpSave(deployClone(bare), (d) => put(d, "content/pages/a.md", "editor"));
    mainCommit(bare, (d) => put(d, "content/pages/a.md", "developer"));
    const next = deployClone(bare);
    runOverlay(next);
    assert.equal(read(next, "content/pages/a.md"), "editor");
  });

  it("carries a CP edit across a second deploy and a second save", () => {
    const bare = origin({ "content/pages/a.md": "template a", "content/pages/b.md": "template b" });
    cpSave(deployClone(bare), (d) => put(d, "content/pages/a.md", "editor a"));
    // Deploy, then the CP saves something else on that container.
    const second = deployClone(bare);
    runOverlay(second);
    cpSave(second, (d) => put(d, "content/pages/b.md", "editor b"));
    mainCommit(bare, (d) => put(d, "content/pages/c.md", "new in main"));
    const third = deployClone(bare);
    runOverlay(third);
    assert.equal(read(third, "content/pages/a.md"), "editor a");
    assert.equal(read(third, "content/pages/b.md"), "editor b");
    assert.equal(read(third, "content/pages/c.md"), "new in main");
  });

  it("serves main's content when there is no cms-content yet", () => {
    const bare = origin({ "content/pages/a.md": "main" });
    const next = deployClone(bare);
    runOverlay(next);
    assert.equal(read(next, "content/pages/a.md"), "main");
  });

  it("falls back to restoring whole paths when the histories share no commit", () => {
    const bare = origin({ "content/pages/a.md": "main" });
    // An orphan cms-content, e.g. pushed from another repo.
    const orphan = join(root, `orphan-${++n}`);
    git(root, "init", "-q", "-b", "cms-content", orphan);
    assertIsolated(orphan);
    put(orphan, "content/pages/a.md", "snapshot");
    git(orphan, "add", "-A");
    git(orphan, "commit", "-q", "-m", "snapshot");
    git(orphan, "push", "-q", "--force", bare, "HEAD:refs/heads/cms-content");

    const next = deployClone(bare);
    runOverlay(next);
    assert.equal(read(next, "content/pages/a.md"), "snapshot");
  });
});
