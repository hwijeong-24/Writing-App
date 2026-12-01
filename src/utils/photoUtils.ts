export const MAX_PHOTOS_PER_DIARY = 2;
const MAX_LONGEST_SIDE_PX = 800;
const TARGET_MAX_BYTES = 200 * 1024;
const MAX_DATA_URL_LENGTH = 340_000;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

export function isAcceptedPhotoFile(file: File): boolean {
  if (file.type && ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return true;
  }
  return ALLOWED_EXTENSIONS.test(file.name || '');
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function drawResizedToCanvas(
  source: HTMLImageElement,
  maxSide: number
): HTMLCanvasElement {
  const naturalW = source.naturalWidth || source.width;
  const naturalH = source.naturalHeight || source.height;
  if (!naturalW || !naturalH) {
    throw new Error('The selected image has invalid dimensions.');
  }

  const longest = Math.max(naturalW, naturalH);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image processing is unavailable in this browser.');
  }

  // Paint white backdrop before drawing so transparent PNG/WebP encodes cleanly
  // and re-encoding through canvas strips EXIF/GPS metadata.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  return canvas;
}

/**
 * Resizes photo to <= 800px longest side, re-encodes via <canvas> to remove
 * EXIF/GPS metadata, and compresses to around <= 200 KB.
 */
export async function processDiaryPhoto(file: File): Promise<string> {
  if (!isAcceptedPhotoFile(file)) {
    throw new Error('Please choose a JPG, PNG, or WebP photo.');
  }

  const img = await loadImageElement(file);
  let maxSide = MAX_LONGEST_SIDE_PX;
  let canvas = drawResizedToCanvas(img, maxSide);

  const qualities = [0.85, 0.74, 0.64, 0.54, 0.44, 0.35];
  let bestDataUrl = '';

  for (const quality of qualities) {
    const candidate = canvas.toDataURL('image/jpeg', quality);
    bestDataUrl = candidate;
    if (
      estimateDataUrlBytes(candidate) <= TARGET_MAX_BYTES &&
      candidate.length <= MAX_DATA_URL_LENGTH
    ) {
      return candidate;
    }
  }

  // Secondary gentle downscale only if a very dense photo still exceeds target
  while (
    maxSide > 480 &&
    (estimateDataUrlBytes(bestDataUrl) > TARGET_MAX_BYTES ||
      bestDataUrl.length > MAX_DATA_URL_LENGTH)
  ) {
    maxSide = Math.round(maxSide * 0.8);
    canvas = drawResizedToCanvas(img, maxSide);
    bestDataUrl = canvas.toDataURL('image/jpeg', 0.55);
  }

  return bestDataUrl;
}

const DEVICE_PHOTO_PREFIX = 'wriary_diary_photos_v1_';

export interface StoredDevicePhotos {
  photos: string[];
  deviceOnly: boolean;
}

function getStorageKey(userId: string, diaryId: string): string {
  return `${DEVICE_PHOTO_PREFIX}${userId}_${diaryId}`;
}

export function saveDevicePhotos(
  userId: string,
  diaryId: string,
  photos: string[],
  deviceOnly: boolean
): boolean {
  try {
    if (photos.length === 0) {
      localStorage.removeItem(getStorageKey(userId, diaryId));
      return true;
    }
    const payload: StoredDevicePhotos = {
      photos: photos.slice(0, MAX_PHOTOS_PER_DIARY),
      deviceOnly,
    };
    localStorage.setItem(getStorageKey(userId, diaryId), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadDevicePhotos(
  userId: string,
  diaryId: string
): StoredDevicePhotos | null {
  try {
    const raw = localStorage.getItem(getStorageKey(userId, diaryId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDevicePhotos>;
    if (!Array.isArray(parsed.photos)) return null;
    const validPhotos = parsed.photos
      .filter((p): p is string => typeof p === 'string' && p.startsWith('data:image/'))
      .slice(0, MAX_PHOTOS_PER_DIARY);
    if (validPhotos.length === 0) return null;
    return {
      photos: validPhotos,
      deviceOnly: Boolean(parsed.deviceOnly),
    };
  } catch {
    return null;
  }
}
