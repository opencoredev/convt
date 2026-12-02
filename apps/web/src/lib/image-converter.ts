// Pure helpers for the /tools/image-converter page: output formats, file names, sizes and the
// SVG raster size. The page decodes and encodes in the visitor's browser with <canvas>; nothing
// here touches the network. The SVG sizing follows apps/extension/src/shared/sniff.ts, which
// does the same job for the browser extension.

export const imageTargets = ["png", "jpg", "webp"] as const;
export type ImageTarget = (typeof imageTargets)[number];

export const imageTargetInfo = {
  png: { label: "PNG", mime: "image/png", lossy: false },
  jpg: { label: "JPG", mime: "image/jpeg", lossy: true },
  webp: { label: "WebP", mime: "image/webp", lossy: true },
} as const satisfies Record<ImageTarget, { label: string; mime: string; lossy: boolean }>;

/** What the file picker offers. The browser still decides what it can open. */
export const imageInputAccept =
  "image/png,image/jpeg,image/webp,image/avif,image/gif,image/bmp,image/svg+xml,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.avif,.gif,.bmp,.svg,.heic,.heif";

/** Chrome refuses canvases past 16384px a side or about 268 megapixels; Safari is stricter. */
const MAX_SIDE = 16384;
const MAX_AREA = 268_435_456;

export type Size = { width: number; height: number };

export function fitsCanvas({ width, height }: Size): boolean {
  return width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE
    ? width * height <= MAX_AREA
    : false;
}

/** `holiday.photo.webp` to `holiday.photo.png`; a name with no extension gets one added. */
export function outputName({ name, target }: { name: string; target: ImageTarget }): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${stem || "image"}.${target}`;
}

/** 1536 to "1.5 KB", 2_400_000 to "2.3 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** True when the file's type or name says SVG; SVG needs a size before <canvas> can draw it. */
export function isSvgFile({ type, name }: { type: string; name: string }): boolean {
  return type === "image/svg+xml" || /\.svg$/i.test(name);
}

function isUsableSize({ width, height }: Size): boolean {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
}

/** The width and height an `<svg>` tag declares, in CSS pixels, or null when it gives none. */
export function svgIntrinsicSize(text: string): Size | null {
  // Comments can mention <svg> before the real root tag, so drop them first.
  const tag = /<(?:[^ \t\r\n<>:/!?]+:)?svg\b[^>]*>/i.exec(
    text.replace(/<!--[\s\S]*?-->/g, ""),
  )?.[0];
  if (!tag) return null;
  const attr = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, "i").exec(tag)?.[2]?.trim() ?? null;
  // CSS pixels per absolute unit; em, ex and % depend on context, so they fall back to the
  // viewBox.
  const units: Record<string, number> = {
    "": 1,
    px: 1,
    in: 96,
    cm: 96 / 2.54,
    mm: 96 / 25.4,
    pt: 96 / 72,
    pc: 16,
  };
  const length = (value: string | null): number | null => {
    if (value === null) return null;
    const match = /^\+?([0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?)\s*([a-z]*)$/i.exec(value);
    const scale = units[(match?.[2] ?? "").toLowerCase()];
    if (!match?.[1] || scale === undefined) return null;
    const n = Number(match[1]) * scale;
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const viewBox = attr("viewBox")
    ?.split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const box =
    viewBox && viewBox.length === 4 && (viewBox[2] ?? 0) > 0 && (viewBox[3] ?? 0) > 0
      ? { width: viewBox[2] ?? 0, height: viewBox[3] ?? 0 }
      : null;
  const width = length(attr("width"));
  const height = length(attr("height"));
  if (width !== null && height !== null) return { width, height };
  // One declared side and the viewBox's aspect ratio give the other. Multiply first, as a
  // browser would; if that overflows, divide first; if both fail, use the viewBox.
  if (box && (width !== null || height !== null)) {
    const candidates: Size[] =
      width !== null
        ? [
            { width, height: (width * box.height) / box.width },
            { width, height: width * (box.height / box.width) },
          ]
        : height !== null
          ? [
              { width: (height * box.width) / box.height, height },
              { width: height * (box.width / box.height), height },
            ]
          : [];
    return candidates.find(isUsableSize) ?? box;
  }
  return box;
}

/**
 * The pixel size to draw an SVG at: its declared size, doubled when the longest side is under
 * 1024px so icons stay sharp, and never past 4096px. 512x512 when it declares nothing.
 */
export function svgRasterSize(intrinsic: Size | null): Size {
  // Snap to a millionth of a pixel so float error (1023.9999999 for 1024) can't change the
  // doubling cutoff or which way a half pixel rounds.
  const snap = (n: number) => Math.round(n * 1e6) / 1e6;
  const base = intrinsic
    ? { width: snap(intrinsic.width), height: snap(intrinsic.height) }
    : { width: 512, height: 512 };
  const longest = Math.max(base.width, base.height);
  const scale = Math.min(longest < 1024 ? 2 : 1, 4096 / longest);
  return {
    width: Math.max(1, Math.round(snap(base.width * scale))),
    height: Math.max(1, Math.round(snap(base.height * scale))),
  };
}

/** What a canvas encode produced, judged against the format that was asked for. */
export type EncodeOutcome =
  | { kind: "ok" }
  | { kind: "encode-failed"; message: string }
  | { kind: "unsupported"; message: string };

/**
 * canvas.toBlob hands back null when encoding fails (often an image too large for the browser)
 * and quietly returns a PNG for a type it can't encode, so check both.
 */
export function judgeEncode({
  blob,
  target,
}: {
  blob: { type: string } | null;
  target: ImageTarget;
}): EncodeOutcome {
  const info = imageTargetInfo[target];
  if (!blob) {
    return {
      kind: "encode-failed",
      message: "The browser couldn't save this image. It may be too large for this browser.",
    };
  }
  if (blob.type !== info.mime) {
    return {
      kind: "unsupported",
      message: `This browser can't save ${info.label} files. Pick another format.`,
    };
  }
  return { kind: "ok" };
}

/** The color painted under the image first: white for JPG, which has no transparency. */
export function backgroundFor(target: ImageTarget): string | null {
  return target === "jpg" ? "#ffffff" : null;
}
