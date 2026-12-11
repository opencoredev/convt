// Pure math and presets for /tools/video-file-size-calculator.
// All bitrates are decimal bits/s (1 Mbps = 1,000,000 bits/s, 1 kbps = 1,000 bits/s), which
// matches video encoders like HandBrake and FFmpeg. Sizes are reported in decimal MB/GB
// (1 MB = 1,000,000 bytes, matching macOS Finder and upload limits) alongside binary MiB/GiB
// (1 MiB = 1,048,576 bytes, matching Windows Explorer).

/** Typical MP4/MOV/MKV muxing overhead above raw video and audio streams. */
export const CONTAINER_OVERHEAD_RATIO = 0.02;

export const AUDIO_BITRATE_PRESETS = [0, 64, 96, 128, 160, 192, 256, 320] as const;
export type AudioBitratePreset = (typeof AUDIO_BITRATE_PRESETS)[number];

export type ResolutionPreset = {
  id: string;
  label: string;
  videoMbps: number;
  audioKbps: AudioBitratePreset;
};

export const RESOLUTION_PRESETS = [
  { id: "720p-h264", label: "720p H.264", videoMbps: 5, audioKbps: 128 },
  { id: "1080p-h264", label: "1080p H.264", videoMbps: 8, audioKbps: 128 },
  { id: "1080p-h265", label: "1080p H.265", videoMbps: 4.5, audioKbps: 128 },
  { id: "4k-h265", label: "4K H.265", videoMbps: 18, audioKbps: 192 },
  { id: "4k-h264", label: "4K H.264", videoMbps: 35, audioKbps: 192 },
] as const satisfies readonly ResolutionPreset[];

export type UploadLimitPreset = {
  id: string;
  label: string;
  /** Limit in decimal megabytes (1 MB = 1,000,000 bytes). */
  sizeMb: number;
  note: string;
};

/** Upload limits checked against official docs on 2026-12-08 (except the generic 50 MB web cap). */
export const UPLOAD_LIMIT_PRESETS = [
  { id: "github-free", label: "GitHub free", sizeMb: 10, note: "Issues and PRs on free repos" },
  { id: "gmail", label: "Gmail", sizeMb: 25, note: "Personal email attachment limit" },
  { id: "web-50", label: "50 MB cap", sizeMb: 50, note: "Common chat and web upload cap" },
  { id: "github-paid", label: "GitHub paid", sizeMb: 100, note: "Issues and PRs on paid repos" },
  { id: "slack", label: "Slack", sizeMb: 1000, note: "1 GB per file on all plans" },
] as const satisfies readonly UploadLimitPreset[];

export type SizeEstimate =
  | { kind: "invalid"; reason: string }
  | {
      kind: "ok";
      videoBytes: number;
      audioBytes: number;
      overheadBytes: number;
      totalBytes: number;
      bytesPerMinute: number;
      totalBitrateKbps: number;
    };

export type BitrateRecommendation =
  | { kind: "invalid"; reason: string }
  | { kind: "audio-exceeds-target"; audioWithOverheadBytes: number; targetBytes: number }
  | {
      kind: "ok";
      videoKbps: number;
      videoMbps: number;
      audioKbps: number;
      totalKbps: number;
      estimatedBytes: number;
      guidance: string;
    };

/** Parse a user-typed non-negative finite number; blank or invalid text returns null. */
export function parseNonNegativeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

/** Convert hours, minutes and seconds into total seconds, rejecting invalid inputs. */
export function totalSeconds({
  hours,
  minutes,
  seconds,
}: {
  hours: number;
  minutes: number;
  seconds: number;
}): number | null {
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    hours < 0 ||
    minutes < 0 ||
    seconds < 0
  ) {
    return null;
  }
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) ? total : null;
}

/** Estimate video, audio, container overhead and total file size in bytes. */
export function estimateVideoSize({
  durationSeconds,
  videoMbps,
  audioKbps,
}: {
  durationSeconds: number;
  videoMbps: number;
  audioKbps: number;
}): SizeEstimate {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return { kind: "invalid", reason: "Enter a video length longer than 0 seconds." };
  }
  if (!Number.isFinite(videoMbps) || videoMbps < 0) {
    return { kind: "invalid", reason: "Enter a video bitrate of 0 Mbps or more." };
  }
  if (!Number.isFinite(audioKbps) || audioKbps < 0) {
    return { kind: "invalid", reason: "Enter an audio bitrate of 0 kbps or more." };
  }
  if (videoMbps === 0 && audioKbps === 0) {
    return { kind: "invalid", reason: "Enter a video or audio bitrate above 0." };
  }

  const videoBytes = ((videoMbps * 1_000_000) / 8) * durationSeconds;
  const audioBytes = ((audioKbps * 1_000) / 8) * durationSeconds;
  const rawBytes = videoBytes + audioBytes;
  const overheadBytes = rawBytes * CONTAINER_OVERHEAD_RATIO;
  const totalBytes = rawBytes + overheadBytes;
  const bytesPerMinute = (totalBytes / durationSeconds) * 60;
  const totalBitrateKbps = videoMbps * 1000 + audioKbps;
  if (
    !Number.isFinite(totalBytes) ||
    !Number.isFinite(bytesPerMinute) ||
    !Number.isFinite(totalBitrateKbps)
  ) {
    return { kind: "invalid", reason: "Values are too large to calculate accurately." };
  }

  return {
    kind: "ok",
    videoBytes,
    audioBytes,
    overheadBytes,
    totalBytes,
    bytesPerMinute,
    totalBitrateKbps,
  };
}

/** Solve for the maximum video bitrate (in kbps and Mbps) that fits a target decimal MB size. */
export function calculateTargetBitrate({
  durationSeconds,
  targetSizeMb,
  audioKbps,
}: {
  durationSeconds: number;
  targetSizeMb: number;
  audioKbps: number;
}): BitrateRecommendation {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return { kind: "invalid", reason: "Enter a video length longer than 0 seconds." };
  }
  if (!Number.isFinite(targetSizeMb) || targetSizeMb <= 0) {
    return { kind: "invalid", reason: "Enter a target file size above 0 MB." };
  }
  if (!Number.isFinite(audioKbps) || audioKbps < 0) {
    return { kind: "invalid", reason: "Enter an audio bitrate of 0 kbps or more." };
  }

  const targetBytes = targetSizeMb * 1_000_000;
  const usableBytes = targetBytes / (1 + CONTAINER_OVERHEAD_RATIO);
  const audioBytes = ((audioKbps * 1_000) / 8) * durationSeconds;
  const audioWithOverheadBytes = audioBytes * (1 + CONTAINER_OVERHEAD_RATIO);

  if (!Number.isFinite(targetBytes) || !Number.isFinite(audioWithOverheadBytes)) {
    return { kind: "invalid", reason: "Values are too large to calculate accurately." };
  }
  if (audioBytes >= usableBytes) {
    return { kind: "audio-exceeds-target", audioWithOverheadBytes, targetBytes };
  }
  const availableVideoBytes = usableBytes - audioBytes;
  const exactVideoKbps = (availableVideoBytes * 8) / (durationSeconds * 1_000);
  if (!Number.isFinite(exactVideoKbps)) {
    return { kind: "invalid", reason: "Values are too large to calculate accurately." };
  }
  // Floor to whole kbps so the recommended encoder setting never exceeds the target cap.
  const videoKbps = Math.floor(exactVideoKbps);
  if (videoKbps <= 0) {
    return { kind: "audio-exceeds-target", audioWithOverheadBytes, targetBytes };
  }

  const videoMbps = videoKbps / 1000;
  const totalKbps = videoKbps + audioKbps;
  const estimatedBytes =
    ((totalKbps * 1_000) / 8) * durationSeconds * (1 + CONTAINER_OVERHEAD_RATIO);
  if (!Number.isFinite(estimatedBytes)) {
    return { kind: "invalid", reason: "Values are too large to calculate accurately." };
  }

  return {
    kind: "ok",
    videoKbps,
    videoMbps,
    audioKbps,
    totalKbps,
    estimatedBytes,
    guidance: bitrateGuidance(videoKbps),
  };
}

function bitrateGuidance(videoKbps: number): string {
  if (videoKbps < 500) {
    return "Very tight for video: drop to 480p, switch to H.265/HEVC, lower audio to 64 kbps, or trim the clip.";
  }
  if (videoKbps < 1500) {
    return "Tight for 1080p: scale down to 720p or use H.265/HEVC to keep text and motion clean.";
  }
  if (videoKbps < 4000) {
    return "Good for 720p H.264 or 1080p H.265. Use multi-pass encoding in HandBrake for an accurate size.";
  }
  if (videoKbps < 12000) {
    return "Comfortable for 1080p H.264 or H.265 at 30 fps. HandBrake Constant Quality (RF 20 to 24) often fits easily.";
  }
  return "Plenty of headroom for high-quality 1080p or 4K H.265. Constant Quality will likely produce an even smaller file.";
}

/** Format bytes in decimal units (KB, MB, GB) matching macOS Finder and web upload caps. */
export function formatDecimalSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 MB";
  if (bytes < 1_000_000) {
    const kb = bytes / 1_000;
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  if (bytes < 1_000_000_000) {
    const mb = bytes / 1_000_000;
    return `${mb < 10 ? mb.toFixed(2) : mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
  }
  const gb = bytes / 1_000_000_000;
  return `${gb < 10 ? gb.toFixed(2) : gb.toFixed(1)} GB`;
}

/** Format bytes in binary units (KiB, MiB, GiB) matching Windows Explorer. */
export function formatBinarySize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 MiB";
  const mib = 1024 * 1024;
  const gib = 1024 * 1024 * 1024;
  if (bytes < mib) {
    return `${Math.round(bytes / 1024)} KiB`;
  }
  if (bytes < gib) {
    const value = bytes / mib;
    return `${value < 10 ? value.toFixed(2) : value < 100 ? value.toFixed(1) : Math.round(value)} MiB`;
  }
  const value = bytes / gib;
  return `${value < 10 ? value.toFixed(2) : value.toFixed(1)} GiB`;
}

/** Format a bitrate in kbps into a clean Mbps + kbps label. */
export function formatBitrate(kbps: number): string {
  if (!Number.isFinite(kbps) || kbps < 0) return "0 kbps";
  if (kbps < 1000) return `${Math.round(kbps)} kbps`;
  const mbps = kbps / 1000;
  const mbpsText = mbps < 10 ? mbps.toFixed(2) : mbps.toFixed(1);
  return `${mbpsText} Mbps (${Math.round(kbps).toLocaleString("en-US")} kbps)`;
}

/** Format a duration in seconds as a readable short label like "5 min" or "1h 02m 30s". */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  if (h > 0) {
    if (m === 0 && s === 0) return `${h} hr`;
    return `${h}h ${String(m).padStart(2, "0")}m${s > 0 ? ` ${String(s).padStart(2, "0")}s` : ""}`;
  }
  if (m > 0) {
    return s === 0 ? `${m} min` : `${m}m ${s}s`;
  }
  return `${s} sec`;
}
