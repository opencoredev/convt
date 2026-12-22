import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { cx, focusRing } from "#/components/app/ui";
import { Checked, GuideSection, Prose } from "#/components/site/guide";
import { TextLink, siteColumn } from "#/components/site/layout";
import { VideoSizeCalculator } from "#/components/site/video-size-calculator";
import { guidePath } from "#/lib/guides";
import {
  videoSizeCalculatorFaq,
  videoSizeCalculatorTool,
  videoSizeCalculatorToolDownloadUrl,
  videoSizeCalculatorToolHead,
} from "#/lib/landing-pages";
import { prices, routes } from "#/lib/site";
import {
  RESOLUTION_PRESETS,
  estimateVideoSize,
  formatDecimalSize,
  formatDuration,
} from "#/lib/video-size-calculator";

// A free video file size and bitrate calculator in the browser. All arithmetic lives in
// lib/video-size-calculator.ts; nothing is uploaded and no server call is needed.

const page = videoSizeCalculatorTool;
const downloadUrl = videoSizeCalculatorToolDownloadUrl;
const CHECKED = "December 8, 2026";

const HANDBRAKE_QUALITY_DOCS =
  "https://github.com/HandBrake/HandBrake-docs/blob/master/source/docs/en/latest/workflow/adjust-quality.markdown";
const HANDBRAKE_VIDEOTOOLBOX_DOCS =
  "https://github.com/HandBrake/HandBrake-docs/blob/master/source/docs/en/latest/technical/video-videotoolbox.markdown";

const sections = [
  { id: "table", title: "Size reference table" },
  { id: "compress-mac", title: "Compress video on Mac" },
  { id: "formula", title: "The formula" },
  { id: "limits", title: "Upload limits" },
  { id: "faq", title: "Questions" },
];

const referenceDurations = [30, 60, 300, 600, 1800, 3600] as const;

const referenceRows = referenceDurations.map((durationSeconds) => ({
  label: formatDuration(durationSeconds),
  cells: RESOLUTION_PRESETS.map((preset) => {
    const estimate = estimateVideoSize({
      durationSeconds,
      videoMbps: preset.videoMbps,
      audioKbps: preset.audioKbps,
    });
    return estimate.kind === "ok" ? formatDecimalSize(estimate.totalBytes) : "n/a";
  }),
}));

const uploadLimits = [
  {
    service: "GitHub issues and PRs (free repo)",
    limit: "10 MB",
    notes: "MP4, MOV or WebM videos on repositories owned by free accounts.",
    href: "https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files",
    source: "GitHub Docs",
  },
  {
    service: "Gmail (personal account)",
    limit: "25 MB",
    notes: "Total for all attachments combined; larger files switch to a Google Drive link.",
    href: "https://support.google.com/mail/answer/6584",
    source: "Gmail Help",
  },
  {
    service: "GitHub issues and PRs (paid repo)",
    limit: "100 MB",
    notes:
      "Videos on repositories owned by paid plans; uploads over 10 MB require being an org member, outside collaborator, or on a paid plan.",
    href: "https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files",
    source: "GitHub Docs",
  },
  {
    service: "Slack (all plans)",
    limit: "1 GB",
    notes: "Per-file limit for members and guests across Free, Pro and Business plans.",
    href: "https://slack.com/help/articles/201330736-Add-files-to-Slack",
    source: "Slack Help",
  },
  {
    service: "Apple Mail Drop (iCloud)",
    limit: "5 GB",
    notes:
      "Links expire after 30 days; Apple Mail offers Mail Drop when an attachment exceeds ISP limits.",
    href: "https://support.apple.com/en-us/108329",
    source: "Apple Support",
  },
] as const;

const handbrakeRfRows = [
  { resolution: "480p / 576p SD", x264x265: "RF 18 to 22", svtAv1: "RF 22 to 32" },
  { resolution: "720p HD", x264x265: "RF 19 to 23", svtAv1: "RF 25 to 35" },
  { resolution: "1080p Full HD", x264x265: "RF 20 to 24", svtAv1: "RF 25 to 35" },
  { resolution: "2160p 4K UHD", x264x265: "RF 22 to 28", svtAv1: "RF 25 to 40" },
] as const;

const primaryButton = cx(
  "btn-primary inline-flex shrink-0 items-center justify-center rounded-lg px-4 py-2.5 text-sm/4.5 font-medium",
  focusRing,
);

function Upsell() {
  return (
    <aside
      aria-label="Get convt"
      className="flex flex-col gap-4 rounded-xl bg-page p-4 shadow-[inset_0_0_0_1px_var(--line)] sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-[14px]/[22px] text-ink-2">
        Converting folders of MOV, MKV or WebM videos to MP4, or batch-converting images, audio and
        PDFs? convt runs locally on Mac, Windows and Linux for ${prices.desktop} once.
      </p>
      <a href={downloadUrl} className={primaryButton}>
        Get convt
      </a>
    </aside>
  );
}

export const Route = createFileRoute("/_site/tools/video-file-size-calculator")({
  head: videoSizeCalculatorToolHead,
  component: VideoSizeCalculatorPage,
});

function VideoSizeCalculatorPage() {
  return (
    <article className={cx(siteColumn, "pt-10 pb-20 md:pt-14")}>
      <p className="font-mono text-xs/4 text-ink-2 uppercase">Free tool</p>
      <header className="mt-3 flex max-w-[720px] flex-col gap-4">
        <h1 className="text-[34px]/10 font-semibold tracking-[-0.03em] text-balance md:text-[44px]/12">
          {page.heading}
        </h1>
        <p className="text-[17px]/[27px] text-pretty text-ink-2">
          A 1080p H.264 video at 8 Mbps runs about 62 MB per minute with 128 kbps audio. Enter
          length and bitrate to estimate file size, or enter an upload limit to get the HandBrake
          bitrate.
        </p>
      </header>

      <div className="mt-8 max-w-[720px]">
        <VideoSizeCalculator upsell={<Upsell />} />
      </div>

      <div className="mt-14 grid gap-12 lg:grid-cols-[minmax(0,720px)_220px] lg:justify-between">
        <div className="flex min-w-0 flex-col gap-16">
          <GuideSection id="table" title="Video file size by resolution and length">
            <Prose>
              <p>
                Each cell below uses the same formula as the calculator above, including stereo
                audio (128 kbps for 720p and 1080p, 192 kbps for 4K) and ~2% MP4/MOV/MKV container
                overhead.
              </p>
            </Prose>
            <div
              role="region"
              aria-label="Estimated video file size by duration and resolution"
              tabIndex={0}
              className={cx(
                "overflow-x-auto rounded-2xl shadow-[inset_0_0_0_1px_var(--line)] [scrollbar-width:thin]",
                focusRing,
              )}
            >
              <table className="w-full min-w-[600px] border-collapse text-left text-[13.5px]/5 tabular-nums">
                <thead className="bg-sunken text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Length
                    </th>
                    {RESOLUTION_PRESETS.map((preset) => (
                      <th key={preset.id} scope="col" className="px-3 py-3 font-medium">
                        {preset.label}
                        <span className="block font-mono text-[11px]/4 font-normal text-ink-2">
                          {preset.videoMbps} Mbps
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {referenceRows.map((row) => (
                    <tr key={row.label}>
                      <th scope="row" className="px-4 py-2.5 font-medium text-ink">
                        {row.label}
                      </th>
                      {row.cells.map((value, idx) => (
                        <td
                          key={RESOLUTION_PRESETS[idx]?.id ?? idx}
                          className="px-3 py-2.5 font-mono text-[13px]/5 text-ink-2"
                        >
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GuideSection>

          <GuideSection
            id="compress-mac"
            title="How to compress a video on a Mac without losing quality"
            source={
              <Checked how="docs">
                HandBrake RF ranges and Apple VideoToolbox presets checked on{" "}
                <time dateTime="2026-12-08">{CHECKED}</time> against{" "}
                <TextLink href={HANDBRAKE_QUALITY_DOCS}>HandBrake Adjusting quality</TextLink> and{" "}
                <TextLink href={HANDBRAKE_VIDEOTOOLBOX_DOCS}>
                  HandBrake Apple VideoToolbox docs
                </TextLink>
                .
              </Checked>
            }
          >
            <Prose>
              <p>
                Use <TextLink href="https://handbrake.fr/">HandBrake</TextLink> (free, open-source)
                with Constant Quality encoding for the smallest file that still looks sharp, or
                enter this calculator&apos;s kbps figure under Average Bitrate with Multi-pass
                encoding (matching your chosen audio bitrate on the Audio tab, or removing the audio
                track at 0 kbps) and verify the exported file size when you must fit a fixed upload
                cap.
              </p>
              <p>
                For CPU encoders (x264, x265 and SVT-AV1), a lower RF number means higher quality
                and a larger file. HandBrake&apos;s official starting ranges:
              </p>
            </Prose>

            <div
              role="region"
              aria-label="HandBrake recommended Constant Quality RF settings"
              tabIndex={0}
              className={cx(
                "overflow-x-auto rounded-2xl shadow-[inset_0_0_0_1px_var(--line)] [scrollbar-width:thin]",
                focusRing,
              )}
            >
              <table className="w-full min-w-[460px] border-collapse text-left text-[14px]/5">
                <thead className="bg-sunken text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Resolution
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      x264 / x265
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      SVT-AV1
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {handbrakeRfRows.map((row) => (
                    <tr key={row.resolution}>
                      <th scope="row" className="px-4 py-2.5 font-medium text-ink">
                        {row.resolution}
                      </th>
                      <td className="px-4 py-2.5 font-mono text-[13px]/5 text-ink-2">
                        {row.x264x265}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[13px]/5 text-ink-2">
                        {row.svtAv1}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Prose>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>
                  <strong className="font-semibold">Faster Mac hardware encodes:</strong> under
                  Presets › Hardware in HandBrake, pick{" "}
                  <strong className="font-semibold">H.265 Apple VideoToolbox 1080p</strong> or{" "}
                  <strong className="font-semibold">2160P 4K</strong>. Note that VideoToolbox
                  reverses the quality scale: a higher number means higher quality and a larger
                  file, the opposite of x264 and x265.
                </li>
                <li>
                  <strong className="font-semibold">Built-in macOS option:</strong> for a quick
                  downscale without installing an app, right-click a clip in Finder and pick Quick
                  Actions › Encode Selected Video Files, or open it in QuickTime Player and choose
                  File › Export As. The{" "}
                  <TextLink href={guidePath("mov-to-mp4-mac")}>MOV to MP4 on a Mac</TextLink> guide
                  walks through both.
                </li>
                <li>
                  <strong className="font-semibold">When to use convt vs HandBrake:</strong> convt
                  0.5.0 converts between video containers (MOV, MKV, WebM, AVI and MP4) plus images,
                  audio, PDFs and Office files from Finder&apos;s right-click menu or the CLI for $
                  {prices.desktop} once, with{" "}
                  <TextLink href={routes.formats}>all supported formats</TextLink> listed on one
                  page. It does not compress an MP4 into a smaller MP4 or expose bitrate sliders.
                  See <TextLink href={routes.handbrakeAlternative}>HandBrake alternatives</TextLink>{" "}
                  and <TextLink href={routes.permuteAlternative}>Permute alternatives</TextLink> for
                  a full breakdown, or try the{" "}
                  <TextLink href={routes.imageConverter}>private image converter</TextLink> for
                  single-image jobs.
                </li>
              </ul>
            </Prose>
          </GuideSection>

          <GuideSection id="formula" title="How video file size is calculated">
            <Prose>
              <p>
                Video file size equals total bitrate multiplied by duration, divided by 8 to convert
                bits to bytes, plus container overhead:
              </p>
              <p className="rounded-xl bg-sunken px-4 py-3 font-mono text-[13.5px]/6 text-ink">
                Size (MB) = (Video Mbps + Audio kbps ÷ 1000) × Seconds ÷ 8 × 1.02
              </p>
              <p>
                To solve for a target size cap in HandBrake, the calculator reserves 2% for MP4 or
                MKV muxing overhead, subtracts the audio track, and floors the remaining budget to
                whole kbps so the finished file stays under the limit.
              </p>
              <p>
                macOS Finder and web upload forms count decimal megabytes (1 MB = 1,000,000 bytes),
                while Windows Explorer displays binary mebibytes (1 MiB = 1,048,576 bytes, about
                4.9% smaller numerically for the same file). Both figures appear in the estimate
                above.
              </p>
            </Prose>
          </GuideSection>

          <GuideSection
            id="limits"
            title="Common video upload limits"
            source={
              <Checked how="docs">
                Checked against each service&apos;s official documentation on{" "}
                <time dateTime="2026-12-08">{CHECKED}</time>.
              </Checked>
            }
          >
            <Prose>
              <p>
                Click any limit preset in the calculator&apos;s target-size mode to find the bitrate
                that fits your clip length. If you need to convert an MKV or MOV screen recording to
                MP4 first, see{" "}
                <TextLink href={guidePath("mkv-to-mp4-mac")}>MKV to MP4 on a Mac</TextLink>.
              </p>
            </Prose>
            <div
              role="region"
              aria-label="Common platform video upload limits"
              tabIndex={0}
              className={cx(
                "overflow-x-auto rounded-2xl shadow-[inset_0_0_0_1px_var(--line)] [scrollbar-width:thin]",
                focusRing,
              )}
            >
              <table className="w-full min-w-[540px] border-collapse text-left text-[14px]/5">
                <thead className="bg-sunken text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Service
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Limit
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Notes
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {uploadLimits.map((item) => (
                    <tr key={item.service}>
                      <th scope="row" className="px-4 py-3 font-medium text-ink">
                        {item.service}
                      </th>
                      <td className="px-4 py-3 font-mono text-[13px]/5 whitespace-nowrap text-ink">
                        {item.limit}
                      </td>
                      <td className="px-4 py-3 text-ink-2">
                        {item.notes} <TextLink href={item.href}>{item.source}</TextLink>.
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GuideSection>

          <GuideSection id="faq" title="Questions">
            <dl className="flex flex-col gap-6">
              {videoSizeCalculatorFaq.map((item) => (
                <Question key={item.q} q={item.q}>
                  {item.a}
                </Question>
              ))}
            </dl>
          </GuideSection>
        </div>

        <nav aria-label="On this page" className="max-lg:hidden">
          <div className="sticky top-8 flex flex-col gap-3">
            <p className="font-mono text-[11px]/4 text-ink-2 uppercase">On this page</p>
            <ol className="flex flex-col gap-2.5 border-l border-line">
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className={cx(
                      "-ml-px block border-l border-transparent pl-3 text-[13px]/[18px] text-ink-2 hover:border-ink-2 hover:text-ink",
                      focusRing,
                    )}
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>
      </div>
    </article>
  );
}

function Question({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="text-[16px]/6 font-semibold">{q}</dt>
      <dd className="text-[16px]/[26px] text-ink-2">{children}</dd>
    </div>
  );
}
