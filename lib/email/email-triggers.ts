/**
 * When which email goes out, for one tenant: the rows of Content › Email ›
 * "When". Every automatic route that emails a tenant's contacts, read from the
 * place where it is switched on:
 *
 *   - form confirmation   per form, Forms settings (forms route, step 6c);
 *                         adaptive when email:<form>_followup has variants
 *   - follow-up after a form   settings.adaptiveEmail.onFormSubmit (this page)
 *   - letter follow-up    abm_settings.letter_followup_mode = email (Letters)
 *   - campaign            by hand, on the Send tab
 *
 * Server-only. Each read is best-effort: a failed read shows the route as off.
 */

import "server-only";

import { getAllFormDefinitions } from "@/forms";
import { loadTenantFormSettings } from "@/forms/load-tenant-form-settings";
import { loadTenantFormOverrides } from "@/forms/load-tenant-form-overrides";
import { getAdaptiveBlockByKey } from "@/lib/adaptive-blocks/adaptive-blocks-store";
import { getFollowUpSettings } from "@/lib/abm/letters/letter-results";
import { EMAIL_TEMPLATES } from "./adaptive-email";
import { formConfirmationKey } from "./email-sources";

export interface FormConfirmationTrigger {
  formKey:   string;
  formTitle: string;
  on:        boolean;
  /** Sent through the adaptive pipeline (variants authored), else the plain confirmation. */
  adaptive:  boolean;
  /** The template keys its sends are logged under (adaptive and plain). */
  logKeys:   string[];
}

export interface EmailTriggers {
  confirmations: FormConfirmationTrigger[];
  formFollowUp:  { on: boolean; templateKey: string };
  letterFollowUp: { on: boolean; days: number };
}

export async function loadEmailTriggers(
  tenantId: string,
  tenant: { adaptiveEmail?: { onFormSubmit?: { enabled?: boolean; templateKey?: string } } } | null,
): Promise<EmailTriggers> {
  const forms = getAllFormDefinitions().filter((f) => f.action.sendConfirmation && f.emailRouting?.confirmation);
  const [settings, letter, perForm] = await Promise.all([
    loadTenantFormSettings(tenantId).catch(() => null),
    getFollowUpSettings(tenantId).catch(() => null),
    Promise.all(forms.map(async (f) => {
      const adaptiveKey = `${f.key}_followup`;
      const [override, block] = await Promise.all([
        loadTenantFormOverrides(tenantId, f.key).catch(() => null),
        adaptiveKey in EMAIL_TEMPLATES ? getAdaptiveBlockByKey(`email:${adaptiveKey}`, tenantId).catch(() => null) : Promise.resolve(null),
      ]);
      return { f, override, adaptive: !!block?.adaptiveVariants?.length, adaptiveKey };
    })),
  ]);

  const tenantConfirm = settings?.sendConfirmationEmails ?? true;
  const trig = tenant?.adaptiveEmail?.onFormSubmit;

  return {
    confirmations: perForm.map(({ f, override, adaptive, adaptiveKey }) => ({
      formKey:   f.key,
      formTitle: f.title,
      on:        override?.overrideEnabled ? override.confirmEnabled : tenantConfirm,
      adaptive,
      logKeys:   [formConfirmationKey(f.key), ...(adaptiveKey in EMAIL_TEMPLATES ? [adaptiveKey] : [])],
    })),
    formFollowUp:   { on: !!trig?.enabled, templateKey: trig?.templateKey ?? "" },
    letterFollowUp: { on: letter?.mode === "email", days: letter?.days ?? 3 },
  };
}
