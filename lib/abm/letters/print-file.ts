/**
 * ABM letters — the print file: a zip with adressen.csv, one QR code per
 * letter (PNG and SVG) and a LEESMIJ.txt for whoever prints it.
 *
 * The QR codes travel inside the zip on purpose. A printer's mail-merge tool
 * that downloads images by URL would hit the hosting's bot protection; a file
 * name in the CSV (qr/0001.png) works in Word, InDesign and at any print shop.
 */

import "server-only";

import QRCode                 from "qrcode";
import { strToU8, zipSync }   from "fflate";
import { addressLines, toCsv, SKIP_LABELS, type CsvDelimiter, type CampaignLetter, type CampaignLetters } from "./letter-core";

/** Letter texts per recipient id (fase 2). Absent → the columns stay empty. */
export interface LetterTexts {
  variant:    string;
  headline:   string;
  salutation: string;
  body:       string;
  closing:    string;
  qrCaption:  string;
}

export const PRINT_HEADER = [
  "nummer", "bedrijf", "naam", "voornaam", "functie",
  "adresregel_1", "adresregel_2", "adresregel_3", "adresregel_4", "adresregel_5",
  "straat", "postcode", "plaats", "land",
  "persoonlijke_link", "korte_link", "qr_png", "qr_svg",
  "brief_variant", "kop", "aanhef", "tekst", "afsluiting", "tekst_bij_qr",
  "campagne", "lead_id",
] as const;

/** Pure: one CSV row per letter that may go out. `nr` is the 1-based file number. */
export function printRow(letter: CampaignLetter, nr: number, campaignCode: string, texts?: LetterTexts | null): string[] {
  const lead = letter.lead!;
  const addr = letter.address!;
  const links = letter.links!;
  const p = lead.profile;
  const lines = addressLines(p, addr);
  const file = String(nr).padStart(4, "0");
  return [
    file, p.company ?? "", p.name ?? "", p.firstName ?? "", p.role ?? "",
    lines[0] ?? "", lines[1] ?? "", lines[2] ?? "", lines[3] ?? "", lines[4] ?? "",
    addr.street, addr.postalCode, addr.city, addr.country,
    links.purl, links.vanityUrl, `qr/${file}.png`, `qr/${file}.svg`,
    texts?.variant ?? "", texts?.headline ?? "", texts?.salutation ?? "", texts?.body ?? "", texts?.closing ?? "", texts?.qrCaption ?? "",
    campaignCode, lead.id,
  ];
}

function readme(data: CampaignLetters, count: number, skipped: CampaignLetter[]): string {
  const lines = [
    `Printbestand voor campagne "${data.campaign.name}" (${data.campaign.code})`,
    `Gemaakt op ${new Date().toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })}`,
    "",
    `In deze zip: adressen.csv met ${count} brieven, en per brief een QR-code in de map qr/.`,
    "",
    "Samenvoegen:",
    "- adresregel_1 t/m adresregel_5 vormen samen het adresblok (lege regels overslaan).",
    "- qr_png en qr_svg zijn de bestandsnamen van de QR-code bij die brief. Gebruik de SVG voor",
    "  drukwerk (scherp op elk formaat), de PNG voor Word. Druk de QR-code minimaal 2 x 2 cm af.",
    "- korte_link is het adres voor wie liever typt dan scant. Zet het onder de QR-code.",
    "- Elke QR-code is persoonlijk. Verwissel ze niet: de nummers in de bestandsnaam horen bij",
    "  de kolom nummer.",
    "",
    "De CSV is UTF-8. Excel in het Nederlands: kies bij het downloaden de puntkomma-versie.",
  ];
  if (skipped.length) {
    lines.push("", `Niet in dit bestand (${skipped.length}):`);
    for (const s of skipped) {
      const who = s.lead ? (s.lead.profile.company || s.lead.profile.name || s.lead.identifier) : s.recipient.leadId;
      lines.push(`- ${who}: ${SKIP_LABELS[s.skip!]}`);
    }
  }
  return lines.join("\r\n") + "\r\n";
}

export interface PrintZip {
  zip:          Uint8Array;
  /** Recipient ids that are in the file (to mark as exported). */
  recipientIds: string[];
  skipped:      number;
}

export async function buildPrintZip(
  data:   CampaignLetters,
  delim:  CsvDelimiter,
  texts?: Map<string, LetterTexts>,
): Promise<PrintZip> {
  const files: Record<string, Uint8Array> = {};
  const rows: string[][] = [];
  const recipientIds: string[] = [];
  const skipped = data.letters.filter((l) => l.skip);
  let nr = 0;
  for (const letter of data.letters) {
    if (letter.skip) continue;
    nr++;
    const file = String(nr).padStart(4, "0");
    const opts = { errorCorrectionLevel: "M" as const, margin: 4 };
    files[`qr/${file}.png`] = new Uint8Array(await QRCode.toBuffer(letter.links!.purl, { ...opts, type: "png", width: 1200 }));
    files[`qr/${file}.svg`] = strToU8(await QRCode.toString(letter.links!.purl, { ...opts, type: "svg" }));
    rows.push(printRow(letter, nr, data.campaign.code, texts?.get(letter.recipient.id)));
    recipientIds.push(letter.recipient.id);
  }
  files["adressen.csv"] = strToU8(toCsv(PRINT_HEADER, rows, delim));
  files["LEESMIJ.txt"]  = strToU8(readme(data, rows.length, skipped));
  return { zip: zipSync(files, { level: 6 }), recipientIds, skipped: skipped.length };
}
