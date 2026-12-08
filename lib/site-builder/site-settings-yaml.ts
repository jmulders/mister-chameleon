/**
 * lib/site-builder/site-settings-yaml.ts
 *
 * Sets top-level keys in a Statamic site_settings.yaml, line by line, so the
 * rest of the file stays exactly as it was (a YAML round trip would rewrite
 * every line). A key that is not there yet is added at the end.
 */

const quote = (value: string) =>
  /^[A-Za-z0-9][A-Za-z0-9._@/-]*$/.test(value) ? value : `'${value.replace(/'/g, "''")}'`;

export function setTopLevelKeys(yaml: string, values: Readonly<Record<string, string>>): string {
  let out = yaml.endsWith("\n") || yaml === "" ? yaml : `${yaml}\n`;
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}: ${quote(value)}`;
    // The key's own line plus any indented or list lines under it.
    const pattern = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:.*\\n(?:[ -].*\\n)*`, "m");
    out = pattern.test(out) ? out.replace(pattern, `${line}\n`) : `${out}${line}\n`;
  }
  return out;
}
