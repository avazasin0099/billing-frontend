/**
 * Shrinks an uploaded image so it can be stored with the shop settings: fits it inside
 * `maxSize` × `maxSize` px and returns a PNG data URL (keeps transparency), falling back to
 * WebP/JPEG when the PNG is still too heavy.
 */
export async function resizeImageToDataUrl(file: File, maxSize = 320, maxBytes = 250_000): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/.test(file.type)) {
    throw new Error('Please choose a PNG, JPG or WebP image.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('That file could not be read as an image.'));
      el.src = url;
    });
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth || maxSize, img.naturalHeight || maxSize));
    const width = Math.max(1, Math.round((img.naturalWidth || maxSize) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxSize) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image resizing is not supported in this browser.');
    ctx.drawImage(img, 0, 0, width, height);

    const approxBytes = (dataUrl: string) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    let out = canvas.toDataURL('image/png');
    if (approxBytes(out) > maxBytes) out = canvas.toDataURL('image/webp', 0.85);
    if (!out.startsWith('data:image/webp') || approxBytes(out) > maxBytes) {
      // JPEG has no transparency — paint white behind the logo first.
      const flat = document.createElement('canvas');
      flat.width = width;
      flat.height = height;
      const fctx = flat.getContext('2d')!;
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(0, 0, width, height);
      fctx.drawImage(canvas, 0, 0);
      if (approxBytes(out) > maxBytes) out = flat.toDataURL('image/jpeg', 0.85);
    }
    if (approxBytes(out) > maxBytes) throw new Error('That image is too detailed. Try a simpler or smaller logo.');
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
