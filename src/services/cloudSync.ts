import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AccentThemeId,
  BookmarkItem,
  BrowsingHistoryRecord,
  SearchEngineId,
  SpeedDialItem,
} from '../types/browser';
import { ACCENT_THEMES } from '../utils/browserEngine';

export interface SyncedUserPreferences {
  searchEngine: SearchEngineId;
  accentTheme: AccentThemeId;
  showBookmarksBar: boolean;
  showWallpaper: boolean;
  customAccentHex?: string;
  customBgHex?: string;
  glowIntensity?: number;
  bgDepth?: number;
}

export interface LoadedCloudBundle {
  preferences: SyncedUserPreferences | null;
  bookmarks: BookmarkItem[];
  speedDial: SpeedDialItem[];
  history: BrowsingHistoryRecord[];
}

const HEX6_RE = /^#[0-9a-fA-F]{6}$/;

function attachValidThemePrefs(
  target: Record<string, unknown>,
  prefs: SyncedUserPreferences
): void {
  if (typeof prefs.customAccentHex === 'string' && HEX6_RE.test(prefs.customAccentHex)) {
    target.customAccentHex = prefs.customAccentHex.toUpperCase();
  }
  if (typeof prefs.customBgHex === 'string' && HEX6_RE.test(prefs.customBgHex)) {
    target.customBgHex = prefs.customBgHex.toUpperCase();
  }
  if (typeof prefs.glowIntensity === 'number' && Number.isFinite(prefs.glowIntensity)) {
    target.glowIntensity = Math.max(0, Math.min(100, Math.round(prefs.glowIntensity)));
  }
  if (typeof prefs.bgDepth === 'number' && Number.isFinite(prefs.bgDepth)) {
    target.bgDepth = Math.max(0, Math.min(100, Math.round(prefs.bgDepth)));
  }
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function timestampToMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

function clampString(value: string, maxLen: number, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function normalizeHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const href = parsed.href;
    if (href.length < 8 || href.length > 2048) return null;
    return href;
  } catch {
    return null;
  }
}

export async function ensureUserProfile(
  user: User,
  prefs: SyncedUserPreferences
): Promise<boolean> {
  if (!user.emailVerified) return false;
  const uid = user.uid;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const displayName = clampString(
    user.displayName || user.email?.split('@')[0] || 'Vortex User',
    120,
    'Vortex User'
  );
  const email = clampString(user.email || 'user@example.com', 254, 'user@example.com');
  const photoURL =
    typeof user.photoURL === 'string' && user.photoURL.length > 0 && user.photoURL.length <= 512
      ? user.photoURL
      : null;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const createPayload: Record<string, unknown> = {
        ownerId: uid,
        displayName,
        email,
        searchEngine: prefs.searchEngine,
        accentTheme: prefs.accentTheme,
        showBookmarksBar: prefs.showBookmarksBar,
        showWallpaper: prefs.showWallpaper,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      attachValidThemePrefs(createPayload, prefs);
      if (photoURL) {
        createPayload.photoURL = photoURL;
      }
      await setDoc(ref, createPayload);
    } else {
      const updatePayload: Record<string, unknown> = {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) {
        updatePayload.photoURL = photoURL;
      }
      await updateDoc(ref, updatePayload);
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudPreferences(
  uid: string,
  prefs: SyncedUserPreferences
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      searchEngine: prefs.searchEngine,
      accentTheme: prefs.accentTheme,
      showBookmarksBar: prefs.showBookmarksBar,
      showWallpaper: prefs.showWallpaper,
      updatedAt: serverTimestamp(),
    };
    attachValidThemePrefs(payload, prefs);
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserCloudBundle(uid: string): Promise<LoadedCloudBundle> {
  let preferences: SyncedUserPreferences | null = null;

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const d = userSnap.data();
      const rawEngine = d.searchEngine === 'duckduckgo' ? 'duckduckgo' : 'google';
      const rawTheme =
        typeof d.accentTheme === 'string' && d.accentTheme in ACCENT_THEMES
          ? (d.accentTheme as AccentThemeId)
          : 'crimson';
      preferences = {
        searchEngine: rawEngine,
        accentTheme: rawTheme,
        showBookmarksBar: typeof d.showBookmarksBar === 'boolean' ? d.showBookmarksBar : true,
        showWallpaper: typeof d.showWallpaper === 'boolean' ? d.showWallpaper : true,
        customAccentHex:
          typeof d.customAccentHex === 'string' && HEX6_RE.test(d.customAccentHex)
            ? d.customAccentHex
            : undefined,
        customBgHex:
          typeof d.customBgHex === 'string' && HEX6_RE.test(d.customBgHex)
            ? d.customBgHex
            : undefined,
        glowIntensity:
          typeof d.glowIntensity === 'number' && Number.isFinite(d.glowIntensity)
            ? Math.max(0, Math.min(100, Math.round(d.glowIntensity)))
            : undefined,
        bgDepth:
          typeof d.bgDepth === 'number' && Number.isFinite(d.bgDepth)
            ? Math.max(0, Math.min(100, Math.round(d.bgDepth)))
            : undefined,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  const bookmarks: BookmarkItem[] = [];
  try {
    const bmQ = query(
      collection(db, 'users', uid, 'bookmarks'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const bmSnap = await getDocs(bmQ);
    bmSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const folder =
        d.folder === 'Work' || d.folder === 'Reading List' ? d.folder : 'Bookmarks Bar';
      if (typeof d.title === 'string' && typeof d.url === 'string') {
        bookmarks.push({
          id: docSnap.id,
          title: d.title,
          url: d.url,
          folder,
          createdAt: timestampToMillis(d.createdAt),
        });
      }
    });
    bookmarks.sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/bookmarks`);
  }

  const speedDial: SpeedDialItem[] = [];
  try {
    const sdQ = query(
      collection(db, 'users', uid, 'shortcuts'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const sdSnap = await getDocs(sdQ);
    sdSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.title === 'string' && typeof d.url === 'string') {
        speedDial.push({
          id: docSnap.id,
          title: d.title,
          url: d.url,
          shortCode: typeof d.shortCode === 'string' ? d.shortCode : 'W',
          accent: typeof d.accent === 'string' ? d.accent : '#FA1E4E',
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/shortcuts`);
  }

  const history: BrowsingHistoryRecord[] = [];
  try {
    const histQ = query(
      collection(db, 'users', uid, 'history'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const histSnap = await getDocs(histQ);
    histSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.title === 'string' && typeof d.url === 'string') {
        history.push({
          id: docSnap.id,
          title: d.title,
          url: d.url,
          visitedAt: timestampToMillis(d.visitedAt),
          engine:
            d.engine === 'google' || d.engine === 'duckduckgo' ? d.engine : undefined,
        });
      }
    });
    history.sort((a, b) => b.visitedAt - a.visitedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/history`);
  }

  return { preferences, bookmarks, speedDial, history };
}

export async function syncBookmarkCreate(uid: string, item: BookmarkItem): Promise<void> {
  const safeUrl = normalizeHttpUrl(item.url);
  if (!safeUrl) return;
  const docId = sanitizeFirestoreId(item.id);
  const path = `users/${uid}/bookmarks/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'bookmarks', docId), {
      ownerId: uid,
      title: clampString(item.title, 200, 'Bookmark'),
      url: safeUrl,
      folder: item.folder,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncBookmarkDelete(uid: string, bookmarkId: string): Promise<void> {
  const docId = sanitizeFirestoreId(bookmarkId);
  const path = `users/${uid}/bookmarks/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bookmarks', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncShortcutCreate(uid: string, item: SpeedDialItem): Promise<void> {
  const safeUrl = normalizeHttpUrl(item.url);
  if (!safeUrl) return;
  const docId = sanitizeFirestoreId(item.id);
  const path = `users/${uid}/shortcuts/${docId}`;
  const validHex = /^#[0-9a-fA-F]{3,8}$/.test(item.accent) ? item.accent : '#FA1E4E';
  try {
    await setDoc(doc(db, 'users', uid, 'shortcuts', docId), {
      ownerId: uid,
      title: clampString(item.title, 80, 'Shortcut'),
      url: safeUrl,
      shortCode: clampString(item.shortCode, 4, 'W'),
      accent: validHex,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncShortcutDelete(uid: string, shortcutId: string): Promise<void> {
  const docId = sanitizeFirestoreId(shortcutId);
  const path = `users/${uid}/shortcuts/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'shortcuts', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncHistoryAdd(
  uid: string,
  entry: BrowsingHistoryRecord
): Promise<void> {
  const docId = sanitizeFirestoreId(entry.id);
  const path = `users/${uid}/history/${docId}`;
  const url = clampString(entry.url, 2048, 'vortex://start');
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampString(entry.title, 240, url),
    url,
    visitedAt: serverTimestamp(),
  };
  if (entry.engine === 'google' || entry.engine === 'duckduckgo') {
    payload.engine = entry.engine;
  }
  try {
    await setDoc(doc(db, 'users', uid, 'history', docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncHistoryDelete(uid: string, historyId: string): Promise<void> {
  const docId = sanitizeFirestoreId(historyId);
  const path = `users/${uid}/history/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncHistoryClear(uid: string, historyIds: string[]): Promise<void> {
  if (historyIds.length === 0) return;
  const path = `users/${uid}/history`;
  try {
    const batch = writeBatch(db);
    historyIds.slice(0, 50).forEach((id) => {
      batch.delete(doc(db, 'users', uid, 'history', sanitizeFirestoreId(id)));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
