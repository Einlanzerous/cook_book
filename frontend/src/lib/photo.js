// Stored photos (COOK-19) come in three widths; the file names follow
// backend/src/services/photos.js. Outside links have one size, so they get `src` alone.
const LOCAL = /^(\/photos\/[0-9a-f]{32})\.webp$/

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']

export const isStoredPhoto = (url) => LOCAL.test(url || '')

/**
 * Attributes for an <img>: v-bind="photoAttrs(url, '(min-width: 768px) 560px, 100vw')".
 * `sizes` is how wide the picture is drawn; the browser picks the file from it.
 */
export function photoAttrs(url, sizes) {
  const base = LOCAL.exec(url || '')?.[1]
  if (!base) return { src: url }
  return { src: url, srcset: `${base}-480.webp 480w, ${base}-960.webp 960w, ${url} 1920w`, sizes }
}

/** Why this file cannot be uploaded, or '' when it can. The server decides again. */
export function photoProblem(file, maxBytes) {
  if (!PHOTO_TYPES.includes(file.type)) return 'Use a JPEG, PNG, WebP or AVIF photo.'
  if (maxBytes && file.size > maxBytes) return `That photo is too large (at most ${Math.floor(maxBytes / 1024 / 1024)} MB).`
  return ''
}
