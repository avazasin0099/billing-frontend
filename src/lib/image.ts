export interface ResizeImageOptions {
  /** Longest side, in px. The image is shrunk further if it is still over `maxBytes`. */
  maxSize?: number;
  /** Size cap for the encoded image. */
  maxBytes?: number;
  /**
   * Make the paper transparent (for a signature or stamp photographed on paper), so only the
   * ink prints.
   */
  transparentWhite?: boolean;
}

/**
 * What paper removal did:
 * - removed: paper found and made transparent
 * - already-clear: no paper, and the image already has a transparent background (a cut-out PNG)
 * - none-found: no light, plain paper area found in an opaque image (e.g. a coloured
 *   background); the image is kept as it is
 */
export type PaperRemoval = 'removed' | 'already-clear' | 'none-found';

const MIN_SIZE = 160;

const NO_INK = 'No ink was found in that photo. Use dark ink on white paper and fill the photo with it.';

/** Pixels that would visibly print (alpha above ~12%). */
function visiblePixels(ctx: CanvasRenderingContext2D, width: number, height: number): number {
  const px = ctx.getImageData(0, 0, width, height).data;
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 32) n++;
  return n;
}

/** Perceived brightness 0–255 (rounded, so it matches the histogram bins exactly). */
const brightness = (px: Uint8ClampedArray, i: number) =>
  Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);

const approxBytes = (dataUrl: string) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

/**
 * Removes the paper from a photo or scan of ink on paper. The paper colour is estimated from
 * the image itself, so grey or warm paper under indoor light is removed too, and the ink that
 * is kept is white-balanced against it. Only opaque pixels are looked at, so a scan with a
 * transparent border still has its paper removed, and an image that is already cut out (no
 * paper left) is not touched.
 */
export function removePaper(ctx: CanvasRenderingContext2D, width: number, height: number): PaperRemoval {
  let data: ImageData;
  try {
    data = ctx.getImageData(0, 0, width, height);
  } catch {
    throw new Error('That image could not be processed. Please choose a PNG or JPG photo.');
  }
  const px = data.data;

  // Brightness histogram of the opaque pixels.
  const hist = new Uint32Array(256);
  let opaque = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    hist[brightness(px, i)]++;
    opaque++;
  }
  if (!opaque) throw new Error(NO_INK);
  // Mostly transparent already: usually a cut-out image, ready to use, whose brightest part is
  // (maybe light) ink. It is only treated as holding paper when that part is truly white and
  // is what meets the transparent area (a scan of white paper on a large transparent canvas).
  const mostlyClear = opaque <= (px.length / 4) * 0.7;
  if (mostlyClear) {
    // It must have something that shows on a white bill (not e.g. a white signature exported
    // for dark mode, or a few stray pixels).
    let showsOnWhite = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] >= 128 && Math.min(px[i], px[i + 1], px[i + 2]) < 230) showsOnWhite++;
    }
    if (showsOnWhite < Math.max(30, (px.length / 4) * 0.002)) {
      throw new Error('Nothing in that image would show on a white bill. Use a dark signature or stamp.');
    }
  }
  // Paper is the brightest part of the picture. Taking the brightest 10% still finds it when
  // ink covers most of the photo (a tightly cropped round stamp).
  let cutoff = 255;
  for (let seen = 0, target = opaque * 0.1; cutoff > 0; cutoff--) {
    seen += hist[cutoff];
    if (seen >= target) break;
  }

  /**
   * No paper found: is the image already cut out (fine as it is), or is there a background
   * that is kept (the user is told)? Fully opaque → background. With some transparency
   * (e.g. a round stamp cut out tightly, transparent only in the corners): a dark image is a
   * cut-out (paper is never dark); a light one is a background if its edge, where it meets the
   * transparent part, is light (e.g. a scan of coloured paper with a transparent margin).
   */
  /** True when most of the opaque area's border with the transparent area is light. */
  const lightBoundary = (): boolean => {
    let boundary = 0, light = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (px[i + 3] < 128) continue;
        const nextToClear =
          (x > 0 && px[i - 4 + 3] < 128) ||
          (x < width - 1 && px[i + 4 + 3] < 128) ||
          (y > 0 && px[i - width * 4 + 3] < 128) ||
          (y < height - 1 && px[i + width * 4 + 3] < 128);
        if (!nextToClear) continue;
        boundary++;
        if (brightness(px, i) >= cutoff * 0.9) light++;
      }
    }
    return boundary > 0 && light >= boundary * 0.5;
  };
  const noPaper = (): PaperRemoval => {
    if (mostlyClear) return 'already-clear';
    if (opaque > (px.length / 4) * 0.95) return 'none-found';
    if (cutoff < 140) return 'already-clear';
    return lightBoundary() ? 'none-found' : 'already-clear';
  };
  // Mostly transparent: only truly white paper that meets the transparent area is removed.
  // A light but not white area there (grey or warm paper in an indoor photo) is kept, and the
  // user is told; anything else is a ready-made cut-out.
  if (mostlyClear) {
    const paperEdge = cutoff >= 140 && lightBoundary();
    if (!paperEdge) return 'already-clear';
    if (cutoff < 225) return 'none-found';
  }

  // Average colour of those brightest pixels.
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128 || brightness(px, i) < cutoff) continue;
    r += px[i];
    g += px[i + 1];
    b += px[i + 2];
    n++;
  }
  if (!n) return noPaper();
  const paper = [r / n, g / n, b / n];
  const top = Math.max(...paper);
  // Paper is light (even in dim indoor light) and nearly colourless (a warm cast is fine).
  // Anything else is not paper — e.g. the ink of an already cut-out stamp — so leave it alone.
  if (cutoff < 140 || (top - Math.min(...paper)) / top > 0.22) return noPaper();

  // The paper colour is estimated per block, so shadows and uneven light are removed too:
  // each block takes the colour of its brightest 10% of pixels if that looks like paper
  // (light enough and nearly colourless); blocks that are all ink borrow from their neighbours.
  const bs = Math.max(8, Math.round(Math.min(width, height) / 10));
  const gx = Math.ceil(width / bs), gy = Math.ceil(height / bs);
  let blocks: (number[] | null)[] = new Array(gx * gy).fill(null);
  const bh = new Uint32Array(256);
  for (let by = 0; by < gy; by++) {
    for (let bx = 0; bx < gx; bx++) {
      const xs = bx * bs, ys = by * bs, xe = Math.min(width, xs + bs), ye = Math.min(height, ys + bs);
      bh.fill(0);
      let cnt = 0;
      for (let y = ys; y < ye; y++) {
        for (let x = xs; x < xe; x++) {
          const i = (y * width + x) * 4;
          if (px[i + 3] < 128) continue;
          bh[brightness(px, i)]++;
          cnt++;
        }
      }
      if (!cnt) continue;
      let cut = 255;
      for (let seen = 0, target = cnt * 0.1; cut > 0; cut--) {
        seen += bh[cut];
        if (seen >= target) break;
      }
      let br = 0, bg = 0, bb = 0, bn = 0;
      for (let y = ys; y < ye; y++) {
        for (let x = xs; x < xe; x++) {
          const i = (y * width + x) * 4;
          if (px[i + 3] < 128 || brightness(px, i) < cut) continue;
          br += px[i];
          bg += px[i + 1];
          bb += px[i + 2];
          bn++;
        }
      }
      const col = [br / bn, bg / bn, bb / bn];
      const mx = Math.max(...col);
      if (mx >= top * 0.6 && (mx - Math.min(...col)) / mx <= 0.22) blocks[by * gx + bx] = col;
    }
  }
  for (let pass = 0; pass < gx + gy && blocks.includes(null); pass++) {
    const next = blocks.slice();
    for (let by = 0; by < gy; by++) {
      for (let bx = 0; bx < gx; bx++) {
        if (blocks[by * gx + bx]) continue;
        const sum = [0, 0, 0];
        let k = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = bx + dx, ny = by + dy;
            const nb = nx >= 0 && ny >= 0 && nx < gx && ny < gy ? blocks[ny * gx + nx] : null;
            if (!nb) continue;
            sum[0] += nb[0];
            sum[1] += nb[1];
            sum[2] += nb[2];
            k++;
          }
        }
        if (k) next[by * gx + bx] = [sum[0] / k, sum[1] / k, sum[2] / k];
      }
    }
    blocks = next;
  }
  const grid = blocks.map((b0) => b0 || paper);

  // Flat block colours and their reciprocals, so the per-pixel work below allocates nothing
  // and mostly multiplies (this runs for every pixel of a canvas up to 960×960).
  const col = new Float64Array(gx * gy * 3);
  const inv = new Float64Array(gx * gy * 3);
  grid.forEach((c0, k) => {
    for (let ch = 0; ch < 3; ch++) {
      col[k * 3 + ch] = c0[ch];
      inv[k * 3 + ch] = 1 / Math.max(1, c0[ch]);
    }
  });
  /** 1 / paper colour (per channel) chosen by paperAt for the last pixel. */
  const paperInv = new Float64Array(3);
  let pr = 0, pg = 0, pb = 0, bestLight = 0;
  const tryBlock = (k: number) => {
    const l = Math.min(pr * inv[k], pg * inv[k + 1], pb * inv[k + 2]);
    if (l > bestLight) {
      bestLight = l;
      paperInv[0] = inv[k];
      paperInv[1] = inv[k + 1];
      paperInv[2] = inv[k + 2];
    }
  };

  /**
   * The paper colour that best explains a pixel: the blend between the four nearest block
   * centres, or any one of those four blocks (so a sharp shadow edge does not leave a line).
   * Ink is darker than all of them, so it is never mistaken for paper. Fills paperInv.
   */
  const paperAt = (x: number, y: number) => {
    const fx = Math.min(gx - 1, Math.max(0, (x + 0.5) / bs - 0.5));
    const fy = Math.min(gy - 1, Math.max(0, (y + 0.5) / bs - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(gx - 1, x0 + 1), y1 = Math.min(gy - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const ka = (y0 * gx + x0) * 3, kb = (y0 * gx + x1) * 3, kc = (y1 * gx + x0) * 3, kd = (y1 * gx + x1) * 3;
    const wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
    const i = (y * width + x) * 4;
    pr = px[i];
    pg = px[i + 1];
    pb = px[i + 2];
    // The blend first: on a tie it wins.
    for (let ch = 0; ch < 3; ch++) {
      paperInv[ch] = 1 / Math.max(1, col[ka + ch] * wa + col[kb + ch] * wb + col[kc + ch] * wc + col[kd + ch] * wd);
    }
    bestLight = Math.min(pr * paperInv[0], pg * paperInv[1], pb * paperInv[2]);
    tryBlock(ka);
    tryBlock(kb);
    tryBlock(kc);
    tryBlock(kd);
  };

  // White-balanced against the paper: paper → ~1, ink → well below 1.
  const lightestAt = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    paperAt(x, y);
    return Math.min(1, px[i] * paperInv[0], px[i + 1] * paperInv[1], px[i + 2] * paperInv[2]);
  };

  // Paper surrounds the ink, so most of the visible edge of the picture must be paper.
  // (Otherwise the bright part is the drawing itself, e.g. white ink on a dark background.)
  let edgeOpaque = 0, edgePaper = 0;
  const edge = (x: number, y: number) => {
    if (px[(y * width + x) * 4 + 3] < 128) return;
    edgeOpaque++;
    if (lightestAt(x, y) > 0.86) edgePaper++;
  };
  for (let x = 0; x < width; x++) { edge(x, 0); edge(x, height - 1); }
  for (let y = 1; y < height - 1; y++) { edge(0, y); edge(width - 1, y); }
  // A scan with a transparent border has few opaque edge pixels: rely on the checks above.
  const edgeCount = 2 * width + 2 * Math.max(0, height - 2);
  if (edgeOpaque >= edgeCount * 0.5 && edgePaper < edgeOpaque * 0.5) return noPaper();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      paperAt(x, y);
      const nr = Math.min(1, px[i] * paperInv[0]);
      const ng = Math.min(1, px[i + 1] * paperInv[1]);
      const nb = Math.min(1, px[i + 2] * paperInv[2]);
      const lightest = Math.min(nr, ng, nb);
      if (lightest > 0.86) {
        px[i + 3] = 0; // paper → transparent
        continue;
      }
      if (lightest > 0.7) {
        // Soften the edge between ink and paper instead of a hard cut-out.
        px[i + 3] = Math.round(px[i + 3] * ((0.86 - lightest) / 0.16));
      }
      px[i] = Math.round(nr * 255);
      px[i + 1] = Math.round(ng * 255);
      px[i + 2] = Math.round(nb * 255);
    }
  }

  // Blank paper or ink too faint: nothing would print, so say so instead of saving an empty image.
  let inked = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 64) inked++;
  if (inked < Math.max(30, (px.length / 4) * 0.002)) throw new Error(NO_INK);
  ctx.putImageData(data, 0, 0);
  return 'removed';
}

type Canvas2D = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

function makeCanvas(w: number, h: number): Canvas2D {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image resizing is not supported in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

/** Scales `source` (srcW × srcH) to fit `size`, halving step by step so fine pen strokes survive. */
function scaleCanvas(source: CanvasImageSource, srcW: number, srcH: number, size: number): Canvas2D {
  const scale = Math.min(1, size / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  let src = source, sw = srcW, sh = srcH;
  while (sw / 2 >= w && sh / 2 >= h) {
    const step = makeCanvas(Math.round(sw / 2), Math.round(sh / 2));
    step.ctx.drawImage(src, 0, 0, step.canvas.width, step.canvas.height);
    src = step.canvas;
    sw = step.canvas.width;
    sh = step.canvas.height;
  }
  const out = makeCanvas(w, h);
  out.ctx.drawImage(src, 0, 0, w, h);
  return out;
}

/**
 * Bounding box of the visible pixels (alpha above ~12%) plus a small margin, or null when
 * there are none or the box is already the whole image.
 */
export function inkBounds(
  px: Uint8ClampedArray,
  width: number,
  height: number
): { x: number; y: number; w: number; h: number } | null {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] <= 32) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  const m = Math.max(2, Math.round(Math.max(x1 - x0, y1 - y0) * 0.04));
  x0 = Math.max(0, x0 - m);
  y0 = Math.max(0, y0 - m);
  x1 = Math.min(width - 1, x1 + m);
  y1 = Math.min(height - 1, y1 + m);
  if (x0 === 0 && y0 === 0 && x1 === width - 1 && y1 === height - 1) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Crops the canvas to its ink (see {@link inkBounds}). */
function cropToInk(c: Canvas2D): Canvas2D {
  const box = inkBounds(c.ctx.getImageData(0, 0, c.canvas.width, c.canvas.height).data, c.canvas.width, c.canvas.height);
  if (!box) return c;
  const out = makeCanvas(box.w, box.h);
  out.ctx.drawImage(c.canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  return out;
}

/** True when every pixel is fully opaque (so JPEG loses nothing). */
function isOpaque(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const px = ctx.getImageData(0, 0, width, height).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 255) return false;
    return true;
  } catch {
    return false;
  }
}

/** Smallest encoding of the canvas: PNG, then real WebP, then (only when opaque is fine) JPEG. */
function encode(canvas: HTMLCanvasElement, allowJpeg: boolean, maxBytes: number): string {
  let out = canvas.toDataURL('image/png');
  if (approxBytes(out) <= maxBytes) return out;

  // Some browsers (older iOS Safari) cannot encode WebP and silently return PNG instead.
  const webp = canvas.toDataURL('image/webp', 0.85);
  if (webp.startsWith('data:image/webp') && approxBytes(webp) < approxBytes(out)) out = webp;
  if (approxBytes(out) <= maxBytes || !allowJpeg) return out;

  // JPEG has no transparency — paint white behind the image first.
  const flat = document.createElement('canvas');
  flat.width = canvas.width;
  flat.height = canvas.height;
  const fctx = flat.getContext('2d')!;
  fctx.fillStyle = '#ffffff';
  fctx.fillRect(0, 0, flat.width, flat.height);
  fctx.drawImage(canvas, 0, 0);
  const jpeg = flat.toDataURL('image/jpeg', 0.85);
  return approxBytes(jpeg) < approxBytes(out) ? jpeg : out;
}

/**
 * Shrinks an uploaded image so it can be stored with the shop settings: fits it inside
 * `maxSize` × `maxSize` px and returns a PNG data URL (keeps transparency), falling back to
 * WebP/JPEG and then to smaller sizes when it is still too heavy. With `transparentWhite`,
 * also reports whether the paper could be removed.
 */
export async function resizeImage(
  file: File,
  options: ResizeImageOptions = {}
): Promise<{ dataUrl: string; paper: PaperRemoval | null }> {
  const { maxSize = 320, maxBytes = 250_000, transparentWhite = false } = options;
  // Same list as the file picker (accept=) and the message below.
  const allowed = /^image\/(png|jpeg|webp)$/;
  if (!allowed.test(file.type)) {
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
    const naturalW = img.naturalWidth || maxSize;
    const naturalH = img.naturalHeight || maxSize;

    // Ink images are worked on at twice the stored size: after cropping to the ink, the result
    // is still sharp at the stored size.
    const workSize = Math.min(transparentWhite ? maxSize * 2 : maxSize, Math.max(naturalW, naturalH));
    let work = scaleCanvas(img, naturalW, naturalH, workSize);
    const paper = transparentWhite ? removePaper(work.ctx, work.canvas.width, work.canvas.height) : null;
    // Paper removed (or already transparent): keep only the ink and a small margin, so the
    // signature or stamp fills its space on the bill instead of a big empty frame.
    if (paper === 'removed' || paper === 'already-clear') work = cropToInk(work);
    // JPEG drops transparency: fine for a logo (as before), and for an ink image only when
    // nothing in it is transparent.
    const allowJpeg = !transparentWhite || (paper === 'none-found' && isOpaque(work.ctx, work.canvas.width, work.canvas.height));

    // Try the stored size first, then step down until it fits.
    const workW = work.canvas.width, workH = work.canvas.height;
    const firstSize = Math.min(maxSize, Math.max(workW, workH));
    for (let size = firstSize; ; size = Math.round(size * 0.75)) {
      const { canvas, ctx } = scaleCanvas(work.canvas, workW, workH, size);
      // Shrinking thins fine pen strokes; never save a size where the ink has faded away.
      if (transparentWhite && visiblePixels(ctx, canvas.width, canvas.height) < 30) {
        throw new Error(
          'The ink is too thin to keep at this size. Photograph it closer, or sign with a thicker pen.'
        );
      }
      const dataUrl = encode(canvas, allowJpeg, maxBytes);
      if (approxBytes(dataUrl) <= maxBytes) return { dataUrl, paper };
      if (size * 0.75 < MIN_SIZE) break;
    }
    throw new Error('That image is too detailed. Try a simpler or smaller image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
