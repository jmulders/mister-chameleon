/**
 * Admin — Tenant › Personalization › Theme switching
 *
 * Maps contextual decision rules to themes: when a rule fires, visitors see the
 * paired theme for their session. Moved out of the Design page (which now owns
 * the visual token system) into Personalization, where rule-driven behaviour
 * lives.
 */

import { notFound }            from "next/navigation";
import { getTenantById }       from "@/tenant/server";
import { normalizeThemeKey }   from "@/tenant";
import { isThemePresetKey }    from "@/design-system/theme/presets";
import { getTenantRulesAction } from "@/app/admin/tenants/[tenantId]/rules/actions";
import { ThemeRulesEditor }     from "@/app/admin/tenants/[tenantId]/design/_components/ThemeRulesEditor";
import { THEME_CATALOG }        from "@/design-system/theme/presets";
import { buildThemeWeekSchedule } from "@/lib/design/theme-schedule";
import { ThemeWeekOverview }    from "./_components/ThemeWeekOverview";

export default async function ThemeSwitchingPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const { tenantId } = await params;
  const [tenant, rulesResult] = await Promise.all([
    getTenantById(tenantId),
    getTenantRulesAction(tenantId),
  ]);

  if (!tenant) notFound();

  const rulesConfig  = rulesResult.ok ? rulesResult.config : undefined;
  const safeThemeKey = normalizeThemeKey(tenant.design?.theme ?? "default");
  // A curated theme is named. A tenant with its own look ("custom", or the
  // default with colours of its own) is not a stock theme: the pill said
  // "Modern SaaS" for frissel's custom look (owner, 8 Dec 2026).
  const ownLook      = !isThemePresetKey(safeThemeKey) && (safeThemeKey !== "default" || Boolean(tenant.design?.tokenOverrides));
  const defaultTheme = isThemePresetKey(safeThemeKey) ? safeThemeKey : ownLook ? null : "modern-saas";

  // The week at a glance, from the same resolver the site uses.
  const timezone = tenant.timezone ?? "Europe/Amsterdam";
  const catalog  = defaultTheme ? THEME_CATALOG.find((e) => e.presetKey === defaultTheme) : undefined;
  const schedule = rulesResult.ok && rulesResult.seed !== "invalid"
    ? buildThemeWeekSchedule({
        config:        rulesConfig,
        tenantDefault: defaultTheme ?? "modern-saas",
        own: {
          label:  ownLook || !catalog ? "Your own style" : `Your style (${catalog.label})`,
          swatch: tenant.design?.tokenOverrides?.color?.primary ?? catalog?.swatchColor ?? "#6366f1",
        },
        timezone,
      })
    : null;

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Theme switching</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Map decision rules to themes. When a rule fires, the visitor sees the
          paired theme for the rest of their visit (up to four hours). A built-in
          trigger or audience profile added here only switches the theme; it never
          changes which content a visitor sees.
        </p>
      </div>

      {!rulesResult.ok && (
        <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          The rules could not be loaded, so no mappings are shown: {rulesResult.error}
        </p>
      )}
      {rulesResult.ok && rulesResult.seed === "invalid" && (
        <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          The saved rules cannot be read, so theme mappings cannot be changed here until
          they are fixed in the Rules editor.
        </p>
      )}

      {schedule && <ThemeWeekOverview schedule={schedule} timezone={timezone} />}

      <ThemeRulesEditor
        tenantId={tenantId}
        rulesConfig={rulesConfig}
        defaultTheme={defaultTheme}
        customSwatch={tenant.design?.tokenOverrides?.color?.primary}
      />
    </div>
  );
}
