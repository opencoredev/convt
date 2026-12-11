import { useId, useState, type ReactNode } from "react";

import { cx, focusRing } from "#/components/app/ui";
import {
  AUDIO_BITRATE_PRESETS,
  RESOLUTION_PRESETS,
  UPLOAD_LIMIT_PRESETS,
  calculateTargetBitrate,
  estimateVideoSize,
  formatBinarySize,
  formatBitrate,
  formatDecimalSize,
  formatDuration,
  parseNonNegativeNumber,
  totalSeconds,
  type AudioBitratePreset,
  type BitrateRecommendation,
  type SizeEstimate,
} from "#/lib/video-size-calculator";

type Mode = "size" | "bitrate";

const modes = [
  { id: "size", label: "Estimate file size" },
  { id: "bitrate", label: "Find bitrate for target size" },
] as const satisfies readonly { id: Mode; label: string }[];

const numberInputClass = cx(
  "w-full rounded-lg bg-page px-3 py-2 font-mono text-[14px]/5 tabular-nums text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-2/60",
  focusRing,
);

const presetButtonClass = (active: boolean) =>
  cx(
    "cursor-pointer rounded-lg px-2.5 py-1.5 text-[13px]/4.5 font-medium transition-colors",
    active
      ? "bg-ink text-page"
      : "bg-page text-ink-2 shadow-[inset_0_0_0_1px_var(--line)] hover:text-ink",
    focusRing,
  );

export function VideoSizeCalculator({ upsell }: { upsell: ReactNode }) {
  const modeName = useId();
  const hoursId = useId();
  const minutesId = useId();
  const secondsId = useId();
  const videoBitrateId = useId();
  const targetSizeId = useId();
  const audioId = useId();

  const [mode, setMode] = useState<Mode>("size");
  const [hoursText, setHoursText] = useState("0");
  const [minutesText, setMinutesText] = useState("5");
  const [secondsText, setSecondsText] = useState("0");
  const [videoMbpsText, setVideoMbpsText] = useState("8");
  const [targetMbText, setTargetMbText] = useState("25");
  const [audioKbps, setAudioKbps] = useState<AudioBitratePreset>(128);

  const hours = parseNonNegativeNumber(hoursText);
  const minutes = parseNonNegativeNumber(minutesText);
  const seconds = parseNonNegativeNumber(secondsText);
  const duration =
    hours !== null && minutes !== null && seconds !== null
      ? totalSeconds({ hours, minutes, seconds })
      : null;

  const videoMbps = parseNonNegativeNumber(videoMbpsText);
  const targetMb = parseNonNegativeNumber(targetMbText);

  const sizeResult: SizeEstimate =
    duration === null
      ? { kind: "invalid", reason: "Enter whole or decimal numbers of 0 or more for duration." }
      : videoMbps === null
        ? { kind: "invalid", reason: "Enter a video bitrate of 0 Mbps or more." }
        : estimateVideoSize({ durationSeconds: duration, videoMbps, audioKbps });

  const bitrateResult: BitrateRecommendation =
    duration === null
      ? { kind: "invalid", reason: "Enter whole or decimal numbers of 0 or more for duration." }
      : targetMb === null
        ? { kind: "invalid", reason: "Enter a target file size above 0 MB." }
        : calculateTargetBitrate({ durationSeconds: duration, targetSizeMb: targetMb, audioKbps });

  const activeResolution = RESOLUTION_PRESETS.find(
    (preset) => preset.videoMbps === videoMbps && preset.audioKbps === audioKbps,
  );
  const activeLimit = UPLOAD_LIMIT_PRESETS.find((preset) => preset.sizeMb === targetMb);

  return (
    <div className="flex flex-col gap-6 rounded-2xl bg-panel p-5 shadow-[inset_0_0_0_1px_var(--line)] md:p-6">
      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className="sr-only">Calculation mode</legend>
        <div className="flex flex-wrap gap-1 rounded-lg p-1 shadow-[inset_0_0_0_1px_var(--line)]">
          {modes.map((option) => (
            <label key={option.id} className="relative">
              <input
                type="radio"
                name={modeName}
                value={option.id}
                checked={mode === option.id}
                onChange={() => setMode(option.id)}
                className="peer sr-only"
              />
              <span className="block cursor-pointer rounded-md px-3 py-1.5 text-sm/4.5 font-medium text-ink-2 peer-checked:bg-ink peer-checked:text-page hover:text-ink peer-checked:hover:text-page peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-green">
                {option.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm/4.5 font-medium text-ink-2">Video length</legend>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={hoursId} className="text-[12px]/4 text-ink-2">
                Hours
              </label>
              <input
                id={hoursId}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={hoursText}
                onChange={(event) => setHoursText(event.currentTarget.value)}
                className={numberInputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={minutesId} className="text-[12px]/4 text-ink-2">
                Minutes
              </label>
              <input
                id={minutesId}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={minutesText}
                onChange={(event) => setMinutesText(event.currentTarget.value)}
                className={numberInputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={secondsId} className="text-[12px]/4 text-ink-2">
                Seconds
              </label>
              <input
                id={secondsId}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={secondsText}
                onChange={(event) => setSecondsText(event.currentTarget.value)}
                className={numberInputClass}
              />
            </div>
          </div>
        </fieldset>

        {mode === "size" ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-sm/4.5 font-medium text-ink-2">Resolution preset</span>
              <div className="flex flex-wrap gap-2">
                {RESOLUTION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={activeResolution?.id === preset.id}
                    onClick={() => {
                      setVideoMbpsText(String(preset.videoMbps));
                      setAudioKbps(preset.audioKbps);
                    }}
                    className={presetButtonClass(activeResolution?.id === preset.id)}
                  >
                    {preset.label} ({preset.videoMbps} Mbps)
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={videoBitrateId} className="text-sm/4.5 font-medium text-ink-2">
                  Video bitrate (Mbps)
                </label>
                <input
                  id={videoBitrateId}
                  type="number"
                  min={0}
                  step={0.5}
                  inputMode="decimal"
                  value={videoMbpsText}
                  onChange={(event) => setVideoMbpsText(event.currentTarget.value)}
                  className={numberInputClass}
                />
              </div>
              <AudioSelect id={audioId} value={audioKbps} onChange={setAudioKbps} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-sm/4.5 font-medium text-ink-2">Upload limit preset</span>
              <div className="flex flex-wrap gap-2">
                {UPLOAD_LIMIT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={activeLimit?.id === preset.id}
                    onClick={() => setTargetMbText(String(preset.sizeMb))}
                    className={presetButtonClass(activeLimit?.id === preset.id)}
                  >
                    {preset.label} (
                    {preset.sizeMb >= 1000 ? `${preset.sizeMb / 1000} GB` : `${preset.sizeMb} MB`})
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={targetSizeId} className="text-sm/4.5 font-medium text-ink-2">
                  Target file size (MB)
                </label>
                <input
                  id={targetSizeId}
                  type="number"
                  min={0.5}
                  step="any"
                  inputMode="decimal"
                  value={targetMbText}
                  onChange={(event) => setTargetMbText(event.currentTarget.value)}
                  className={numberInputClass}
                />
              </div>
              <AudioSelect id={audioId} value={audioKbps} onChange={setAudioKbps} />
            </div>
          </div>
        )}
      </div>

      <div
        aria-live="polite"
        className="flex flex-col gap-4 rounded-xl bg-page p-4 shadow-[inset_0_0_0_1px_var(--line)] md:p-5"
      >
        {mode === "size" ? (
          <SizeOutcome result={sizeResult} durationSeconds={duration ?? 0} />
        ) : (
          <BitrateOutcome
            result={bitrateResult}
            durationSeconds={duration ?? 0}
            targetSizeMb={targetMb ?? 0}
          />
        )}
      </div>

      {upsell}
    </div>
  );
}

function AudioSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: AudioBitratePreset;
  onChange: (next: AudioBitratePreset) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm/4.5 font-medium text-ink-2">
        Audio bitrate (kbps)
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const parsed = Number(event.currentTarget.value);
          const match = AUDIO_BITRATE_PRESETS.find((preset) => preset === parsed);
          if (match !== undefined) onChange(match);
        }}
        className={numberInputClass}
      >
        {AUDIO_BITRATE_PRESETS.map((kbps) => (
          <option key={kbps} value={kbps}>
            {kbps === 0 ? "0 kbps (no audio)" : `${kbps} kbps`}
          </option>
        ))}
      </select>
    </div>
  );
}

function SizeOutcome({
  result,
  durationSeconds,
}: {
  result: SizeEstimate;
  durationSeconds: number;
}) {
  switch (result.kind) {
    case "invalid":
      return (
        <p className="text-[14px]/[22px] text-[#b42318] dark:text-[#f97066]">{result.reason}</p>
      );
    case "ok": {
      const fitsLimits = UPLOAD_LIMIT_PRESETS.filter((preset) => preset.id !== "web-50");
      return (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-mono text-[11px]/4 text-ink-2 uppercase">Estimated file size</p>
              <p className="mt-1 font-mono text-[28px]/9 font-semibold tracking-[-0.02em] tabular-nums">
                {formatDecimalSize(result.totalBytes)}
              </p>
              <p className="mt-0.5 text-[13px]/5 text-ink-2 tabular-nums">
                {formatBinarySize(result.totalBytes)} on Windows ·{" "}
                {formatDecimalSize(result.bytesPerMinute)}/min for {formatDuration(durationSeconds)}
              </p>
            </div>
            <div className="text-left font-mono text-[12px]/5 text-ink-2 tabular-nums sm:text-right">
              <div>Video: {formatDecimalSize(result.videoBytes)}</div>
              <div>Audio: {formatDecimalSize(result.audioBytes)}</div>
              <div>Container (~2%): {formatDecimalSize(result.overheadBytes)}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-divider pt-3">
            {fitsLimits.map((limit) => {
              const fits = result.totalBytes <= limit.sizeMb * 1_000_000;
              const capLabel =
                limit.sizeMb >= 1000 ? `${limit.sizeMb / 1000} GB` : `${limit.sizeMb} MB`;
              return (
                <span
                  key={limit.id}
                  className={cx(
                    "rounded-md px-2 py-1 font-mono text-[11.5px]/4 tabular-nums",
                    fits
                      ? "bg-green-tint text-[#157f4a] dark:text-green"
                      : "bg-chip text-ink-2 shadow-[inset_0_0_0_1px_var(--chip-line)]",
                  )}
                >
                  {fits ? "Fits" : "Over"} {limit.label} ({capLabel})
                </span>
              );
            })}
          </div>
        </div>
      );
    }
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}

function BitrateOutcome({
  result,
  durationSeconds,
  targetSizeMb,
}: {
  result: BitrateRecommendation;
  durationSeconds: number;
  targetSizeMb: number;
}) {
  switch (result.kind) {
    case "invalid":
      return (
        <p className="text-[14px]/[22px] text-[#b42318] dark:text-[#f97066]">{result.reason}</p>
      );
    case "audio-exceeds-target":
      return (
        <div className="flex flex-col gap-1.5">
          <p className="text-[14px]/[22px] font-medium text-[#b42318] dark:text-[#f97066]">
            Audio alone needs {formatDecimalSize(result.audioWithOverheadBytes)}, leaving no room
            for video under {formatDecimalSize(result.targetBytes)}.
          </p>
          <p className="text-[13px]/5 text-ink-2">
            Lower the audio bitrate (64 or 96 kbps), raise the target size, or trim the clip.
          </p>
        </div>
      );
    case "ok":
      return (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-mono text-[11px]/4 text-ink-2 uppercase">
                Max video bitrate for{" "}
                {targetSizeMb >= 1000 ? `${targetSizeMb / 1000} GB` : `${targetSizeMb} MB`}
              </p>
              <p className="mt-1 font-mono text-[26px]/8 font-semibold tracking-[-0.02em] tabular-nums">
                {formatBitrate(result.videoKbps)}
              </p>
              <p className="mt-0.5 text-[13px]/5 text-ink-2 tabular-nums">
                For {formatDuration(durationSeconds)} with {result.audioKbps} kbps audio and 2%
                container headroom (est. {formatDecimalSize(result.estimatedBytes)}).
              </p>
            </div>
          </div>
          <p className="border-t border-divider pt-3 text-[13.5px]/[21px] text-ink-2">
            {result.guidance} In HandBrake, set Video › Average Bitrate (kbps) to{" "}
            <span className="font-mono font-medium text-ink">{result.videoKbps}</span> with
            Multi-pass encoding checked,{" "}
            {result.audioKbps === 0
              ? "remove the audio track on the Audio tab"
              : `match the Audio tab to ${result.audioKbps} kbps`}
            , and check the exported file size before uploading.
          </p>
        </div>
      );
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}
