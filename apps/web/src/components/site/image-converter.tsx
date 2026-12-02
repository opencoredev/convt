import { useEffect, useId, useState, type DragEvent, type ReactNode } from "react";

import { cx, focusRing } from "#/components/app/ui";
import {
  backgroundFor,
  fitsCanvas,
  formatBytes,
  imageInputAccept,
  imageTargetInfo,
  imageTargets,
  isSvgFile,
  judgeEncode,
  outputName,
  svgIntrinsicSize,
  svgRasterSize,
  type ImageTarget,
  type Size,
} from "#/lib/image-converter";

// The converter on /tools/image-converter. It decodes the picked file with the browser's own
// image decoder, draws it on a <canvas> and encodes it with canvas.toBlob, all in this tab. It
// makes no network request: the file never leaves the visitor's browser.

type State =
  | { kind: "empty" }
  | { kind: "working"; file: File }
  | {
      kind: "done";
      file: File;
      url: string;
      name: string;
      bytes: number;
      size: Size;
      target: ImageTarget;
      /** The quality this file was encoded at. */
      quality: number;
    }
  | { kind: "error"; file: File | null; message: string };

type Decoded = { image: CanvasImageSource; size: Size; release: () => void };

async function decode(file: File): Promise<Decoded | null> {
  if (isSvgFile(file)) {
    const size = svgRasterSize(svgIntrinsicSize(await file.text()));
    const blob = new Blob([file], { type: "image/svg+xml" });
    return decodeWithElement({ blob, size });
  }
  try {
    const bitmap = await createImageBitmap(file);
    return {
      image: bitmap,
      size: { width: bitmap.width, height: bitmap.height },
      release: () => bitmap.close(),
    };
  } catch {
    // createImageBitmap rejects a few files <img> still reads (some BMPs and ICOs).
    return decodeWithElement({ blob: file, size: null });
  }
}

async function decodeWithElement({
  blob,
  size,
}: {
  blob: Blob;
  size: Size | null;
}): Promise<Decoded | null> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  if (size) {
    image.width = size.width;
    image.height = size.height;
  }
  image.src = url;
  try {
    await image.decode();
    const width = size?.width ?? image.naturalWidth;
    const height = size?.height ?? image.naturalHeight;
    if (width === 0 || height === 0) return null;
    return { image, size: { width, height }, release: () => {} };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function encode({
  canvas,
  mime,
  quality,
}: {
  canvas: HTMLCanvasElement;
  mime: string;
  quality: number | undefined;
}): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

type Converted =
  | { kind: "ok"; blob: Blob; size: Size }
  | { kind: "failed"; message: string }
  | { kind: "superseded" };

async function convert({
  file,
  target,
  quality,
  isCurrent,
}: {
  file: File;
  target: ImageTarget;
  quality: number;
  /** False once a newer file, format or quality replaced this job; it stops before drawing. */
  isCurrent: () => boolean;
}): Promise<Converted> {
  const decoded = await decode(file);
  if (!decoded) {
    return {
      kind: "failed",
      message:
        "This browser can't open that file. Try a PNG, JPG, WebP, AVIF, GIF, BMP or SVG image.",
    };
  }
  const { image, size, release } = decoded;
  try {
    if (!isCurrent()) return { kind: "superseded" };
    if (!fitsCanvas(size)) {
      return { kind: "failed", message: "That image is too large for a browser canvas." };
    }
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return { kind: "failed", message: "This browser has no canvas to draw on." };
    const info = imageTargetInfo[target];
    // JPG has no transparency; paint white underneath so transparent areas don't turn black.
    const background = backgroundFor(target);
    if (background) {
      context.fillStyle = background;
      context.fillRect(0, 0, size.width, size.height);
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, size.width, size.height);
    const blob = await encode({
      canvas,
      mime: info.mime,
      quality: info.lossy ? quality : undefined,
    });
    const outcome = judgeEncode({ blob, target });
    if (outcome.kind !== "ok") return { kind: "failed", message: outcome.message };
    if (!blob) return { kind: "failed", message: "The conversion failed." };
    return { kind: "ok", blob, size };
  } finally {
    release();
  }
}

/** Quality slider moves settle for this long before the image is encoded again. */
const QUALITY_DELAY_MS = 250;

function statusText(state: State): string {
  switch (state.kind) {
    case "empty":
      return "";
    case "working":
      return `Converting ${state.file.name}.`;
    case "error":
      return state.message;
    case "done":
      return `Converted. ${state.name} is ready to download.`;
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}

/** Drop or pick one image, choose PNG, JPG or WebP, and download the result. */
export function ImageConverter({ upsell }: { upsell: ReactNode }) {
  const inputId = useId();
  const qualityId = useId();
  const formatName = useId();
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<ImageTarget>("png");
  const [quality, setQuality] = useState(0.9);
  const [encodeQuality, setEncodeQuality] = useState(0.9);
  const [state, setState] = useState<State>({ kind: "empty" });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setEncodeQuality(quality), QUALITY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [quality]);

  useEffect(() => {
    if (!file) return;
    let current = true;
    let url: string | null = null;
    setState({ kind: "working", file });
    convert({ file, target, quality: encodeQuality, isCurrent: () => current }).then(
      (result) => {
        if (!current || result.kind === "superseded") return;
        if (result.kind === "failed") {
          setState({ kind: "error", file, message: result.message });
          return;
        }
        url = URL.createObjectURL(result.blob);
        setState({
          kind: "done",
          file,
          url,
          name: outputName({ name: file.name, target }),
          bytes: result.blob.size,
          size: result.size,
          target,
          quality: encodeQuality,
        });
      },
      () => {
        if (current) setState({ kind: "error", file, message: "The conversion failed." });
      },
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, target, encodeQuality]);

  const pick = (files: FileList | null) => {
    const next = files?.[0];
    if (next) setFile(next);
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files);
  };

  const lossy = imageTargetInfo[target].lossy;
  // A finished file that no longer matches the chosen format or quality is stale: show it as
  // converting and hide its Download link until the new file is ready.
  const stale =
    state.kind === "done" &&
    (state.file !== file || state.target !== target || (lossy && state.quality !== quality));
  const shown: State =
    stale && state.kind === "done" ? { kind: "working", file: file ?? state.file } : state;

  return (
    <div className="flex flex-col gap-5 rounded-2xl bg-panel p-5 shadow-[inset_0_0_0_1px_var(--line)] md:p-6">
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cx(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green",
          dragging ? "border-green bg-raised" : "border-line hover:border-ink-2",
        )}
      >
        <span className="text-[16px]/6 font-semibold">
          {file ? file.name : "Drop an image here, or click to choose one"}
        </span>
        <span className="text-[13px]/5 text-ink-2">
          {file
            ? `${formatBytes(file.size)}. Drop another file to replace it.`
            : "PNG, JPG, WebP, AVIF, GIF, BMP or SVG. One file at a time."}
        </span>
        <input
          id={inputId}
          type="file"
          accept={imageInputAccept}
          className="sr-only"
          onChange={(event) => {
            pick(event.currentTarget.files);
            // Clear it so choosing the same file again still fires `change`.
            event.currentTarget.value = "";
          }}
        />
      </label>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <fieldset className="flex items-center gap-3">
          <legend className="float-left mr-3 text-sm/4.5 text-ink-2">Save as</legend>
          <div className="flex gap-1 rounded-lg p-1 shadow-[inset_0_0_0_1px_var(--line)]">
            {imageTargets.map((option) => (
              <label key={option} className="relative">
                <input
                  type="radio"
                  name={formatName}
                  value={option}
                  checked={target === option}
                  onChange={() => setTarget(option)}
                  className="peer sr-only"
                />
                <span
                  className={cx(
                    "block cursor-pointer rounded-md px-3 py-1.5 text-sm/4.5 font-medium text-ink-2 peer-checked:bg-ink peer-checked:text-page hover:text-ink peer-checked:hover:text-page peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-green",
                  )}
                >
                  {imageTargetInfo[option].label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {lossy && (
          <div className="flex items-center gap-3">
            <label htmlFor={qualityId} className="text-sm/4.5 text-ink-2">
              Quality
            </label>
            <input
              id={qualityId}
              type="range"
              min={0.5}
              max={1}
              step={0.05}
              value={quality}
              onChange={(event) => setQuality(Number(event.currentTarget.value))}
              className={cx("w-32 accent-[var(--green)]", focusRing)}
            />
            <span className="w-10 font-mono text-[13px]/5 tabular-nums">
              {Math.round(quality * 100)}
            </span>
          </div>
        )}
      </div>

      <p role="status" className="sr-only">
        {statusText(shown)}
      </p>
      <Outcome state={shown} upsell={upsell} />
    </div>
  );
}

function Outcome({ state, upsell }: { state: State; upsell: ReactNode }) {
  switch (state.kind) {
    case "empty":
      return (
        <p className="text-[13px]/5 text-ink-2">
          The image is converted in this browser tab. It isn't uploaded anywhere.
        </p>
      );
    case "working":
      return <p className="text-[14px]/[22px] text-ink-2">Converting {state.file.name}…</p>;
    case "error":
      return (
        <p className="text-[14px]/[22px] text-[#b42318] dark:text-[#f97066]">{state.message}</p>
      );
    case "done":
      return (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <img
              src={state.url}
              alt={`Preview of ${state.name}`}
              width={state.size.width}
              height={state.size.height}
              className="h-auto max-h-40 w-auto max-w-full self-start rounded-lg bg-[repeating-conic-gradient(var(--line)_0_25%,transparent_0_50%)] bg-[length:16px_16px] object-contain"
            />
            <div className="flex flex-col gap-3">
              <p className="text-[14px]/[22px] text-ink-2">
                {state.size.width} × {state.size.height} px, {formatBytes(state.bytes)} (was{" "}
                {formatBytes(state.file.size)})
              </p>
              <a
                href={state.url}
                download={state.name}
                className={cx(
                  "btn-primary inline-flex items-center justify-center self-start rounded-lg px-4 py-2.5 text-sm/4.5 font-medium",
                  focusRing,
                )}
              >
                Download {state.name}
              </a>
            </div>
          </div>
          {upsell}
        </div>
      );
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}
