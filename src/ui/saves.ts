// Keeping the town safe. Safari can clear a website's storage after a week or so unvisited, so besides the save
// in localStorage (every season) there is:
//  - a backup slot: the last save of the previous year (and the town you had before beginning a new one);
//  - Save to file / Load from file, to keep a copy in Files or iCloud;
//  - a request for persistent storage, which Safari grants to Home Screen apps.
export const SAVE_KEY = 'citybuilder-proto-5';
export const BACKUP_KEY = 'citybuilder-proto-5-backup';

export interface SaveBlob { data: string; label: string }

const read = (key: string): SaveBlob | null => {
  try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as SaveBlob) : null; } catch { return null; }
};
const yearOf = (label: string) => Number(/Year (\d+)/.exec(label)?.[1] ?? 0);

export const mainSave = () => read(SAVE_KEY);
export const backupSave = () => read(BACKUP_KEY);

/** Keep the current save in the backup slot. */
export function backUp() {
  const cur = localStorage.getItem(SAVE_KEY);
  if (cur) try { localStorage.setItem(BACKUP_KEY, cur); } catch { /* storage full */ }
}

/** Store a season's save; when a new year begins, last year's final save becomes the backup. */
export function writeSave(blob: SaveBlob) {
  const cur = mainSave();
  if (cur && yearOf(blob.label) > yearOf(cur.label)) backUp();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(blob)); } catch { /* storage full */ }
}

/** Swap the backup in as the town to continue (the current one goes to the backup slot, so it can be swapped back). */
export function restoreBackup() {
  const b = localStorage.getItem(BACKUP_KEY), cur = localStorage.getItem(SAVE_KEY);
  if (!b) return;
  localStorage.setItem(SAVE_KEY, b);
  if (cur) localStorage.setItem(BACKUP_KEY, cur);
}

const fileName = (label: string) => `citybuilder ${label.replace(/,/g, '')}.json`.replace(/\s+/g, '-').toLowerCase();

/** Save the current town to a file: the share sheet on iPhone (Save to Files), a download elsewhere. */
export async function exportSave(): Promise<string> {
  const cur = mainSave();
  if (!cur) return 'No saved town yet.';
  const name = fileName(cur.label);
  const file = new File([JSON.stringify(cur)], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `CityBuilder · ${cur.label}` }); return 'Saved.'; }
    catch (e) { if ((e as Error).name === 'AbortError') return ''; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return `Saved as ${name}.`;
}

/** Pick a save file; resolves to the save, or an error message. */
export function pickSaveFile(): Promise<SaveBlob | string> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json,text/plain';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve('');
      try {
        const blob = JSON.parse(await f.text()) as SaveBlob;
        const inner = JSON.parse(blob.data) as { version?: number };
        if (typeof blob.label !== 'string' || inner.version !== 5) return resolve('That file is a save from an older version of the game.');
        resolve(blob);
      } catch { resolve('That file isn\'t a CityBuilder save.'); }
    };
    input.click();
  });
}

/** Ask the browser not to clear our storage (granted to Home Screen apps). */
export function askPersist() { navigator.storage?.persist?.().catch(() => {}); }
