import { normalizeProgress, type Progress } from '../engine/progress';

export interface BackupFile {
  app: 'rift';
  kind: 'progress';
  version: 1;
  exportedAt: string;
  progress: Progress;
}

export const makeBackup = (p: Progress): string =>
  JSON.stringify({ app: 'rift', kind: 'progress', version: 1, exportedAt: new Date().toISOString(), progress: p } satisfies BackupFile);

/** Parse a backup file/text. Returns the progress or an error message. Never includes the PIN. */
export function parseBackup(text: string): Progress | string {
  let data: unknown;
  try {
    data = JSON.parse(text.trim());
  } catch {
    return "That doesn't look like a Rift backup (not valid JSON).";
  }
  const b = data as Partial<BackupFile>;
  if (b?.app !== 'rift' || !b.progress || typeof b.progress !== 'object') return "That doesn't look like a Rift backup.";
  if (typeof b.progress.xp?.lifetime !== 'number') return 'This backup is missing XP data.';
  return normalizeProgress(b.progress);
}

/** Share sheet on iPhone (save to Files, AirDrop…), download elsewhere. Returns true if handed off. */
export async function exportBackup(p: Progress): Promise<boolean> {
  const json = makeBackup(p);
  const name = `rift-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Rift backup' });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
