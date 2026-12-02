/**
 * Which blocks the admin "Adaptive blocks" page lists for one slot.
 *
 * A slot lists the platform's known keys for it (customized, inherited from the
 * platform, or not configured yet) and then the tenant's own blocks: keys with
 * the slot's prefix that the platform does not know, such as a page's own
 * `hero_page_contact` or a `hero_plaats_veenendaal` written for one town. Those
 * used to be left out, so a tenant could not see or edit them here.
 *
 * Pure: no I/O.
 */

export type BlockStatus = "customized" | "own" | "platform" | "missing";

interface KeyedBlock {
  key:       string;
  tenantId?: string | null;
}

export interface ResolvedSlotBlock<T extends KeyedBlock> {
  blockKey:       string;
  status:         BlockStatus;
  tenantBlock?:   T;
  platformBlock?: T;
}

export function resolveSlotBlocks<T extends KeyedBlock>(
  knownKeys: readonly string[],
  keyPrefix: string,
  tenantId:  string,
  allBlocks: readonly T[],
): ResolvedSlotBlock<T>[] {
  const tenantMap   = new Map<string, T>();
  const platformMap = new Map<string, T>();
  for (const b of allBlocks) {
    if (!b.key.startsWith(keyPrefix)) continue;
    if (b.tenantId === tenantId) tenantMap.set(b.key, b);
    else if (!b.tenantId)        platformMap.set(b.key, b);
  }

  const known = new Set(knownKeys);
  const listed: ResolvedSlotBlock<T>[] = knownKeys.map((key) => {
    const tenantBlock   = tenantMap.get(key);
    const platformBlock = platformMap.get(key);
    const status: BlockStatus = tenantBlock ? "customized" : platformBlock ? "platform" : "missing";
    return { blockKey: key, status, tenantBlock, platformBlock };
  });

  const own = [...tenantMap.keys()]
    .filter((key) => !known.has(key))
    .sort((a, b) => a.localeCompare(b))
    .map((key): ResolvedSlotBlock<T> => ({
      blockKey:      key,
      status:        "own",
      tenantBlock:   tenantMap.get(key),
      platformBlock: platformMap.get(key),
    }));

  return [...listed, ...own];
}

/** True when the tenant has at least one block with this prefix. */
export function tenantHasBlocksWithPrefix(
  keyPrefix: string,
  tenantId:  string,
  allBlocks: readonly KeyedBlock[],
): boolean {
  return allBlocks.some((b) => b.tenantId === tenantId && b.key.startsWith(keyPrefix));
}
