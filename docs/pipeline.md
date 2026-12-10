# Build Pipeline & Release System

Complete guide for the development, staging, and production pipeline.

> **Scope:** this document covers the **Next.js frontend** (→ Vercel). The
> **Statamic CMS** (→ Ploi) has a *separate, much thinner* deploy flow — see
> [`cms-pipeline.md`](./cms-pipeline.md). Most production incidents so far have
> come from CMS config drift, not the frontend pipeline.

---

## Current state & gaps (June 2026)

The pipeline *machinery* below (CI, staging, production, rollback, hotfix) is in
place and correctly wired. Before a developer relies on the `dev → staging →
production` route, close these gaps:

| Gap | Status | Action |
|-----|--------|--------|
| **`develop` is stale** | ~194 commits / ~1 month behind `main` | Reset it: `git checkout develop && git reset --hard origin/main && git push --force-with-lease origin develop` (the few develop-only commits are superseded CI tweaks). |
| **Work goes straight to `main`** | Intentional fast-path; CI test/tsc gate still runs on main | Fine for speed. To *require* the `develop → main` route, enable branch protection (PR + status checks) on both branches. |
| **Staging domain not provisioned** | `staging.misterchameleon.com` not live; the staging tenant host is commented out in `tenant/resolve-tenant.ts` | Provision the domain + uncomment the host when staging is needed. |
| **GitHub secrets / environments** | Required for staging/production deploys to actually run | Verify in *Settings → Secrets* and *Settings → Environments* (see the secrets list below). |
| **CMS has no staging + no CI** | Manual push + Ploi "Deploy now"; config via per-app env vars (drift-prone) | See [`cms-pipeline.md`](./cms-pipeline.md) for the deploy flow and a CMS-staging plan. |

### Required GitHub secrets (frontend)

`ci.yml` / `staging.yml` / `production.yml` reference these — all must exist:

```
VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_PROJECT_ID
SUPABASE_ACCESS_TOKEN, ADMIN_SESSION_SECRET
TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, TEST_SUPABASE_SERVICE_ROLE_KEY
STAGING_SUPABASE_URL, STAGING_SUPABASE_ANON_KEY, STAGING_SUPABASE_SERVICE_ROLE_KEY,
  STAGING_DB_PASSWORD, STAGING_SUPABASE_PROJECT_ID
PRODUCTION_DB_PASSWORD, PRODUCTION_SUPABASE_PROJECT_ID
```

---

## Environment Setup

### Three environments

| Environment | Branch | URL | Supabase project | Stripe mode |
|-------------|--------|-----|-----------------|-------------|
| Development | any feature branch | `localhost:3000` | Shared dev project | Test mode |
| Staging | `develop` | `staging.misterchameleon.com` | Staging project | Test mode |
| Production | `main` | `misterchameleon.com` | Production project | Live mode |

### Environment variables

Each environment has its own set of secrets. Templates are in the repo:

```
.env.local.example          # Development template
.env.staging.example        # Staging template
.env.production.example     # Production template
```

**Critical separation:**
- Staging uses `STRIPE_SECRET_KEY=sk_test_...` (test mode — no real charges).
- Production uses `STRIPE_SECRET_KEY=sk_live_...` (live mode — real charges).
- Each environment has its own Supabase project and service-role key.
- Vercel environment variables are set per environment in the Vercel dashboard.
- GitHub Actions secrets are set at the repository level (with environment scopes for production).

### GitHub environments

Two GitHub environments are configured:
- **staging** — no protection rules, auto-deploys on push to `develop`.
- **production** — requires manual approval from a designated reviewer before deploy runs.

Set these up at: *GitHub repo → Settings → Environments*.

---

## Branch Strategy

```
main                     ← production (protected, requires PR + CI)
develop                  ← staging (protected, requires PR + CI)
feature/<name>           ← feature work (branch from develop)
fix/<name>               ← bug fixes (branch from develop)
hotfix/<name>            ← urgent production fixes (branch from main)
```

### Typical flow

```
feature/my-feature
    │
    ├─► PR → develop   (CI runs, reviewer approves)
    │
develop
    │   (auto-deploys to staging)
    │
    ├─► PR → main      (CI runs, reviewer approves)
    │
main
    │   (manual approval gate → auto-deploys to production)
    │   (auto-tags and creates GitHub release)
```

### Branch protection rules

Configure both `main` and `develop` with:
- Require pull request before merging
- Require status checks to pass (CI workflow)
- Require at least 1 approving review
- No force pushes
- No deletions

---

## Deployment Flow

### CI (runs on every PR)

Triggered by: PRs targeting `main` or `develop`.

```
ci.yml
  ├── verify (npm run verify: eslint, tsc, Node test runner)
  └── build (next build — verifies no compile errors)
```

Both jobs must pass before a PR can be merged (ruleset on `main`). CI does not
run again on the push to `main` after a merge: the PR already ran it, and
production.yml runs verify on the merged commit.

### Staging deploy

Triggered by: push to `develop` (after PR merge).

```
staging.yml
  ├── ci (reusable — same as above)
  ├── migrate (supabase db push → staging project)
  ├── deploy (vercel --target=preview + alias to staging.misterchameleon.com)
  └── healthcheck (curl /api/health, expects 200)
```

### Production deploy

Triggered by: push to `main` (after PR merge from develop).

```
production.yml
  ├── test (npm run verify on the merged commit)
  ├── healthcheck (curl /api/health on production URL; runs in the GitHub
  │                Environment `production`, so reviewers set there approve it)
  └── release (scripts/release.ts --create-tag --push --github-release)
```

Vercel deploys `main` through its own Git integration, so there is no deploy
job here. There is no migrate job either: production migrations are applied
by hand, as reviewed SQL in the production project (see CLAUDE.md).

The release step:
1. Reads commits since the last tag.
2. Determines bump type (major / minor / patch) from conventional commit prefixes.
3. Increments version in `package.json`.
4. Appends to `CHANGELOG.md`.
5. Creates a git tag and pushes it.
6. Creates a GitHub Release with the generated changelog section.

---

## Database Migration Control

Migrations live in `supabase/migrations/` as sequentially-numbered SQL files:

```
20240101000001_create_tenants.sql
20240101000002_create_admin_users.sql
...
20240101000037_create_tenant_form_overrides.sql
```

### Rules

1. **Never edit an existing migration file.** Always create a new migration to make schema changes.
2. **Name migrations descriptively.** Use the format `YYYYMMDDNNNNNN_description.sql`.
3. **Migrations are applied in order.** Each file must be idempotent where possible (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, etc.).
4. **Test migrations on staging first.** The staging deploy applies migrations before the production deploy.

### Creating a new migration

```bash
# Generate a timestamped filename
echo "supabase/migrations/$(date +%Y%m%d%H%M%S)_your_description.sql"

# Or use the Supabase CLI
supabase migration new your_description
```

### Rollback a bad migration

Migrations do not auto-rollback. If a migration causes issues:

1. Write a **new** migration that undoes the change (e.g., `DROP COLUMN`, `DROP TABLE`).
2. Deploy it via the normal pipeline.
3. For catastrophic failures, use Supabase PITR (Point-in-Time Recovery) to restore the database to a pre-migration state, then revert the code.

---

## Release Management

### Versioning

Follows [Semantic Versioning](https://semver.org/):

| Commit prefix | Version bump |
|--------------|-------------|
| `BREAKING CHANGE:` in body | **major** (x.0.0) |
| `feat:` | **minor** (0.x.0) |
| `fix:`, `perf:`, `refactor:`, others | **patch** (0.0.x) |

### Conventional commit prefixes

```
feat:      New feature
fix:       Bug fix
perf:      Performance improvement
refactor:  Code restructuring (no feature/fix)
docs:      Documentation only
test:      Test additions or changes
chore:     Build system, tooling, deps
ci:        CI/CD changes
```

### Manual release (emergency)

```bash
node --experimental-strip-types scripts/release.ts \
  --version=1.2.3 \
  --create-tag \
  --push \
  --github-release
```

### CHANGELOG.md

Auto-generated and committed on each production deploy. Structure:

```markdown
## [1.2.3] — 2024-12-01

### Features
- feat: add billing portal link to admin nav

### Bug Fixes
- fix: correct credit balance display for zero-credit tenants

### Performance
- perf: cache context library matching result per request
```

---

## Rollback Procedure

### Quick rollback (Vercel alias)

For frontend-only issues, roll back in under 2 minutes by pointing the production domain to the previous Vercel deployment:

```bash
# Via GitHub Actions (recommended — requires production environment approval)
# Go to: GitHub → Actions → "Production Rollback" → Run workflow
# Input: previous deployment URL from Vercel dashboard
# Input: reason for rollback

# Or manually via Vercel CLI
vercel alias set <previous-deployment-url> misterchameleon.com
```

The rollback workflow (`rollback.yml`) is a manual `workflow_dispatch` that:
1. Requires production environment approval.
2. Runs `vercel alias` to point the production domain to a previous deployment.
3. Creates a GitHub deployment annotation for the audit trail.

### Full rollback (code + DB)

For schema-breaking changes that require database rollback:

1. Create a new migration that reverts the schema change.
2. Merge it to `develop` → staging deploy → verify.
3. Merge to `main` → production deploy (with approval).
4. If the DB is in an unrecoverable state, use Supabase PITR to restore to a pre-change snapshot, then re-deploy the corresponding code tag.

### Identifying the previous deployment

```bash
# List recent Vercel deployments
vercel ls --prod

# Or via Vercel dashboard: Project → Deployments
```

---

## Hotfix Procedure

For urgent production bugs that cannot wait for the normal `develop → main` flow:

### 1. Branch from main

```bash
git checkout main
git pull origin main
git checkout -b hotfix/brief-description
```

### 2. Make the fix and push

The hotfix CI workflow runs automatically on `hotfix/**` branches:
- Lint + typecheck
- Personalisation-critical tests only (fast — ~2 min vs ~10 min full suite)

### 3. Merge to main via PR

```bash
# Create PR targeting main (not develop)
gh pr create --base main --title "hotfix: description" --body "..."
```

After approval and CI pass, merge to `main`. The production workflow runs automatically (with the manual approval gate).

### 4. Back-merge to develop

After the production deploy succeeds, cherry-pick the fix back to `develop`:

```bash
git checkout develop
git pull origin develop
git cherry-pick <hotfix-commit-sha>
git push origin develop
```

Or create a PR from `hotfix/` to `develop` if the changes need review.

### 5. Delete the hotfix branch

```bash
git push origin --delete hotfix/brief-description
```

### Hotfix checklist

- [ ] Does the fix require a DB migration? If yes, include it in the hotfix branch.
- [ ] Is the fix tested locally against production data patterns?
- [ ] Has staging been smoke-tested after the staging deploy?
- [ ] Is the cherry-pick back to `develop` done to prevent regression on the next release?

---

## Health Check Endpoint

All deployment workflows verify the `/api/health` endpoint returns HTTP 200 after deploy.

The endpoint should return:

```json
{
  "status": "ok",
  "version": "1.2.3",
  "env": "production"
}
```

If you don't have this endpoint yet, create it at `app/api/health/route.ts`:

```typescript
import { NextResponse } from "next/server";
import pkg from "@/package.json";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    status: "ok",
    version: pkg.version,
    env: process.env["NODE_ENV"] ?? "unknown",
  });
}
```
