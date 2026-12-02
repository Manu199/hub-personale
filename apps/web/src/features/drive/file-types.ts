/** How a file can be previewed inside QG (anything else is downloaded). */
export function previewKind(mime: string): 'image' | 'video' | 'audio' | 'pdf' | 'text' | null {
  if (/^image\/(png|jpeg|gif|webp|avif)$/.test(mime)) return 'image';
  if (/^video\/(mp4|webm)$/.test(mime)) return 'video';
  if (/^audio\/(mpeg|mp4|ogg|wav)$/.test(mime)) return 'audio';
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'text/plain') return 'text';
  return null;
}
