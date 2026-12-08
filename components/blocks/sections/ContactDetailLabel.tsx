"use client";

/**
 * The fixed label above a contact detail (address, phone, email, opening
 * hours), in the site language. ContactSectionBlock is a server component and
 * cannot read the site language itself; this small client part does.
 */

import { useSiteLocale } from "@/components/site/SiteLocale";
import { BLOCK_TEXTS } from "@/lib/site-texts/blocks";

export type ContactDetailField = "address" | "phone" | "email" | "openingHours";

export function ContactDetailLabel({ field }: { field: ContactDetailField }) {
  return <>{BLOCK_TEXTS[useSiteLocale()][field]}</>;
}
