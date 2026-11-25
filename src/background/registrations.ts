export type ContentRegistration = {
  id: string;
  matches: string[];
  js: string[];
  allFrames: boolean;
  persistAcrossSessions: boolean;
  runAt: 'document_idle';
};

export type InstalledRegistration = Partial<Omit<ContentRegistration, 'id' | 'runAt'>> & {
  id: string;
  runAt?: string;
  world?: string;
};

export function planRegistrations(registered: readonly InstalledRegistration[], approvedPatterns: Iterable<string>) {
  const missing = new Set(approvedPatterns);
  const remove: string[] = [];
  const usedIds = new Set(registered.map(entry => entry.id));
  for (const entry of registered) {
    if (!entry.id.startsWith('lazywords-')) continue;
    const match = entry.matches?.length === 1 ? entry.matches[0] : undefined;
    if (match && missing.has(match) && entry.js?.length === 1 && entry.js[0] === 'content.js'
      && !entry.allFrames && entry.persistAcrossSessions === false && entry.runAt === 'document_idle'
      && (!entry.world || entry.world === 'ISOLATED')) missing.delete(match);
    else remove.push(entry.id);
  }

  let nextId = 0;
  const add: ContentRegistration[] = [...missing].map(match => {
    while (usedIds.has(`lazywords-${nextId}`)) nextId++;
    return { id: `lazywords-${nextId++}`, matches: [match], js: ['content.js'], allFrames: false, persistAcrossSessions: false, runAt: 'document_idle' };
  });
  return { remove, add, missing };
}
