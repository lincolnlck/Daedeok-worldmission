/**
 * 클라이언트 이미지 목록 캐시 (sessionStorage + fetch)
 * - 같은 폴더 재진입 시 API 생략으로 로딩 속도 개선
 */

const CACHE_KEY_PREFIX = "mission-prayer-images-v4-";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5분

export type ImageItem = {
  fileId: string;
  name: string;
  url: string;
  createdAtMs?: number;
  createdAt?: string;
  updatedAtMs?: number;
  updatedAt?: string;
};

type CachedEntry = { images: ImageItem[]; expiresAt: number };

function getCacheKey(folderId: string): string {
  return `${CACHE_KEY_PREFIX}${folderId}`;
}

let generation = 0;
const REFRESH_KEY = "prayer-refresh-time";
export function clearAllCachedImages(): void {
  if (typeof window === "undefined") return;

  try {
    generation++;
    sessionStorage.setItem(REFRESH_KEY, String(Date.now()));
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith("mission-prayer-images-")) {
        keysToRemove.push(key);
      }
    }

    for (const key of keysToRemove) {
      sessionStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

export function getCachedImages(folderId: string): ImageItem[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(getCacheKey(folderId));
    if (!raw) return null;
    const entry: CachedEntry = JSON.parse(raw);
    if (entry.expiresAt < Date.now()) return null;

    const images = entry.images ?? null;
    if (!images) return null;

    if (
      images.some(
        (image) =>
          typeof image.createdAtMs !== "number" &&
          typeof image.updatedAtMs !== "number",
      )
    ) {
      sessionStorage.removeItem(getCacheKey(folderId));
      return null;
    }

    return images;
  } catch {
    return null;
  }
}

export function setCachedImages(folderId: string, images: ImageItem[]): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CachedEntry = {
      images,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    sessionStorage.setItem(getCacheKey(folderId), JSON.stringify(entry));
  } catch {
    // ignore
  }
}

/**
 * 캐시가 유효하면 캐시 반환, 아니면 /api/images 호출 후 캐시 저장 및 반환
 */
export async function fetchImages(
  folderId: string,
  past = false,
): Promise<{ images: ImageItem[] }> {
  const key = (past ? "past:" : "current:") + folderId;
  const cached = getCachedImages(key);
  if (cached) return { images: cached };

  const requestGeneration = generation;
  let since = 0;
  try {
    since = Number(sessionStorage.getItem(REFRESH_KEY)) || 0;
  } catch {}
  const res = await fetch(
    `/api/images?folderId=${encodeURIComponent(folderId)}&past=${past ? 1 : 0}&since=${since}`,
    { cache: "no-store" },
  );
  const data = await res.json();
  if (data?.error === "archive_unavailable") throw Error(data.error);
  if (!res.ok || !Array.isArray(data?.images))
    throw Error("Image list unavailable");
  const imageList = data.images;
  if (requestGeneration === generation) setCachedImages(key, imageList);
  return { images: imageList };
}
