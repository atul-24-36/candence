import { normalizePreset, VisualPreset } from '../types/visualizer';

const DB_NAME = 'CadenceLibrary';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

export interface SavedTrackRecord {
  id: string;
  title: string;
  audioBlob: Blob;
  audioMimeType: string;
  duration: number;
  rawLrc: string;
  offsetSeconds: number;
  preferredPreset: VisualPreset;
  addedAt: number;
  updatedAt: number;
}

interface BackupTrackItem {
  id: string;
  title: string;
  audioMimeType: string;
  audioBase64: string;
  duration: number;
  rawLrc: string;
  offsetSeconds: number;
  preferredPreset: VisualPreset;
  addedAt: number;
  updatedAt: number;
}

interface LibraryBackupPayload {
  version: number;
  exportedAt: number;
  tracks: BackupTrackItem[];
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('addedAt', 'addedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open CadenceLibrary'));
  });
}

export async function getAllLibraryTracks(): Promise<SavedTrackRecord[]> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      const list = (request.result as SavedTrackRecord[]) || [];
      list.sort((a, b) => b.addedAt - a.addedAt);
      resolve(list);
    };
    request.onerror = () => reject(request.error ?? new Error('Failed to read tracks'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveLibraryTrack(
  track: SavedTrackRecord
): Promise<SavedTrackRecord> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.put(track);

    request.onsuccess = () => resolve(track);
    request.onerror = () => reject(request.error ?? new Error('Failed to save track'));
    tx.oncomplete = () => db.close();
  });
}

export async function deleteLibraryTrack(id: string): Promise<void> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(id);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Failed to delete track'));
    tx.oncomplete = () => db.close();
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode audio blob'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/mpeg' });
}

export async function exportLibraryBackup(): Promise<string> {
  const tracks = await getAllLibraryTracks();
  const serialized: BackupTrackItem[] = [];

  for (const track of tracks) {
    const audioBase64 = await blobToBase64(track.audioBlob);
    serialized.push({
      id: track.id,
      title: track.title,
      audioMimeType: track.audioMimeType || track.audioBlob.type || 'audio/mpeg',
      audioBase64,
      duration: track.duration,
      rawLrc: track.rawLrc,
      offsetSeconds: track.offsetSeconds,
      preferredPreset: track.preferredPreset,
      addedAt: track.addedAt,
      updatedAt: track.updatedAt,
    });
  }

  const payload: LibraryBackupPayload = {
    version: 1,
    exportedAt: Date.now(),
    tracks: serialized,
  };

  return JSON.stringify(payload);
}

export async function importLibraryBackup(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText) as Partial<LibraryBackupPayload>;
  if (!parsed || !Array.isArray(parsed.tracks)) {
    throw new Error('Invalid library backup format');
  }

  let importedCount = 0;
  for (const item of parsed.tracks) {
    if (!item || typeof item.title !== 'string' || typeof item.audioBase64 !== 'string') {
      continue;
    }

    const mimeType = item.audioMimeType || 'audio/mpeg';
    const audioBlob = base64ToBlob(item.audioBase64, mimeType);
    const now = Date.now();

    const record: SavedTrackRecord = {
      id: item.id || `track-${now}-${Math.random().toString(36).slice(2, 8)}`,
      title: item.title,
      audioBlob,
      audioMimeType: mimeType,
      duration: typeof item.duration === 'number' ? item.duration : 0,
      rawLrc: typeof item.rawLrc === 'string' ? item.rawLrc : '',
      offsetSeconds: typeof item.offsetSeconds === 'number' ? item.offsetSeconds : 0,
      preferredPreset: normalizePreset(item.preferredPreset),
      addedAt: typeof item.addedAt === 'number' ? item.addedAt : now,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : now,
    };

    await saveLibraryTrack(record);
    importedCount++;
  }

  return importedCount;
}
