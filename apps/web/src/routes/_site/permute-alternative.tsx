import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { homebrewCommands } from "#/components/app/command-block";
import { cx, focusRing } from "#/components/app/ui";
import {
  Checked,
  Code,
  Commands,
  FactList,
  GuideSection,
  Output,
  Prose,
} from "#/components/site/guide";
import { TextLink, siteColumn } from "#/components/site/layout";
import {
  commandLineConverter,
  macFileConverter,
  permuteAlternative,
  permuteAlternativeDownloadUrl,
  permuteAlternativeFaq,
  permuteAlternativeHead,
} from "#/lib/landing-pages";
import { routes } from "#/lib/site";

// A comparison page for "permute alternative(s)" and buyer prompt convt-007 ("a good alternative
// to Permute for converting video and audio on Mac"). Every competitor fact (version, price,
// platforms, what it converts) was read on the vendor's own site, App Store page or GitHub
// releases on 2026-12-07 and is linked from its block. Every convt command and output below was
// run on the released convt 0.5.0 Linux CLI on 2026-12-07 with generated sample files.

const CHECKED = "December 7, 2026";

const page = permuteAlternative;
const downloadUrl = permuteAlternativeDownloadUrl;

const permuteSite = "https://software.charliemonroe.net/permute/";
const permuteAppStore = "https://apps.apple.com/us/app/permute-4/id6774079417";
const shutterEncoderRelease = "https://github.com/paulpacifico/shutter-encoder/releases/tag/20.5";
const shutterEncoderMacArchive = "https://www.shutterencoder.com/old%20versions/Mac/";
const adapterSite = "https://macroplant.com/adapter";
const handbrakeMp3 = "https://github.com/HandBrake/HandBrake/issues/7078";
const ffmpegLegal = "https://ffmpeg.org/legal.html";
const ffmpegDownload = "https://ffmpeg.org/download.html";

const sections = [
  { id: "compare", title: "Side by side" },
  { id: "switch", title: "When to look elsewhere" },
  { id: "tools", title: "The alternatives" },
  { id: "permute-better", title: "Where Permute is better" },
  { id: "convt", title: "The same jobs in convt" },
  { id: "faq", title: "Questions" },
];

const rows: [string, string, string, string][] = [
  [
    "Permute 4.1.4",
    "$14.99 once, or Setapp",
    "Mac only (macOS 26, Apple silicon)",
    "Video, audio, images, PDF pages to images",
  ],
  [
    "convt 0.5.0",
    "$39 once",
    "Mac (Apple silicon), Windows, Linux",
    "Video, audio, images, PDFs, Office documents",
  ],
  [
    "Shutter Encoder 20.5",
    "Free (donations)",
    "Mac (Apple silicon; Intel from its archive), Windows, Linux",
    "Video, audio, images",
  ],
  [
    "Adapter (Mac 2.1.6, Windows 2.1.2)",
    "Free",
    "Mac and Windows",
    "Video, audio, images, animated GIFs",
  ],
  ["HandBrake 1.11.2", "Free, open source", "Mac, Windows, Linux", "Video to MP4, MKV or WebM"],
  [
    "FFmpeg 9.1",
    "Free, open source",
    "Mac, Windows, Linux",
    "Video and audio, from the command line",
  ],
];

type Tool = {
  name: string;
  href: string;
  bestFor: ReactNode;
  price: ReactNode;
  platforms: ReactNode;
  converts: ReactNode;
  batch: ReactNode;
  shortfalls: ReactNode;
};

const tools: Tool[] = [
  {
    name: "convt",
    href: "/",
    bestFor:
      "Converting video, audio, images and documents from Finder's right-click menu or one command.",
    price: "$39 once for Desktop, with every future desktop update. No free tier.",
    platforms: "macOS 13 or later on Apple silicon, Windows x86_64, Linux x86_64.",
    converts: (
      <>
        MP4, MOV, WebM, MKV, AVI and GIF; MP3, WAV, FLAC, AAC, M4A, OGG and Opus; a dozen image
        formats; PDF pages to images; Word, Excel and PowerPoint to PDF (with LibreOffice, or the
        document pack on Windows). <TextLink href={routes.formats}>Every format</TextLink>.
      </>
    ),
    batch: (
      <>
        A folder in one command, subfolders with <Code>-r</Code>; a Convert with convt menu in
        Finder and in Linux file managers. The Windows Explorer menu isn&apos;t in the installer
        yet.
      </>
    ),
    shortfalls:
      "Version 0.5.0 resizes (video height, image size) but has no trimming, cropping, OCR or transcription, always re-encodes video, picks at most one audio track and can't shrink an MP4 into a smaller MP4. No Intel Mac build.",
  },
  {
    name: "Shutter Encoder",
    href: "https://www.shutterencoder.com/",
    bestFor: "Editors who want a free tool with pro codecs and cuts without re-encoding.",
    price: "Free, funded by donations. GPL-3.0.",
    platforms: (
      <>
        Windows 7 to 11 (64-bit), macOS 11.3 or later on Apple silicon, Linux. An Intel Mac
        installer of 20.5 is in its{" "}
        <TextLink href={shutterEncoderMacArchive}>old-versions archive</TextLink>.
      </>
    ),
    converts:
      "Video, audio (WAV, FLAC, MP3, AAC, Opus) and images (JPEG, JPEG XL). ProRes and DNxHR, plus DVD and Blu-ray tools.",
    batch: (
      <>
        A render queue and presets, and{" "}
        <TextLink href={shutterEncoderRelease}>command-line options since version 20.5</TextLink>.
      </>
    ),
    shortfalls: "No document conversion. Its long list of functions takes some learning.",
  },
  {
    name: "Adapter",
    href: adapterSite,
    bestFor: "Free drag-and-drop conversion with a preview before you commit.",
    price: "Free, from Macroplant.",
    platforms:
      "Mac (version 2.1.6, macOS 10.7 or later; a 3.0 beta adds a Universal build) and Windows 7 or later (version 2.1.2).",
    converts:
      "Video, audio and images, animated GIFs from video frames, and ringtones, with a preview and an estimated output size.",
    batch: "Add files to a queue and apply the same settings to all of them.",
    shortfalls:
      "No document or PDF conversion, no Linux build, and its site names no command-line tool.",
  },
  {
    name: "HandBrake",
    href: "https://handbrake.fr/",
    bestFor: "Re-encoding and shrinking video with fine control, for free.",
    price: "Free, open source (mostly GPL-2.0).",
    platforms: "Mac, Windows and Linux.",
    converts: "Video only, to MP4, MKV or WebM, with presets, filters and track choices.",
    batch: "A queue; a folder opens as one source with a title per video.",
    shortfalls: (
      <>
        No audio-only output: an MP3 export is <TextLink href={handbrakeMp3}>not planned</TextLink>.
        No images or documents. Its{" "}
        <TextLink href={routes.handbrakeAlternative}>alternatives page</TextLink> covers the rest.
      </>
    ),
  },
  {
    name: "FFmpeg",
    href: "https://ffmpeg.org/",
    bestFor: "People at ease in a terminal who want exact control, including remuxing.",
    price: (
      <>
        Free.{" "}
        <TextLink href={ffmpegLegal}>LGPL 2.1 or later; GPL when built with GPL parts</TextLink>.
      </>
    ),
    platforms: (
      <>
        Mac, Windows and Linux.{" "}
        <TextLink href={ffmpegDownload}>ffmpeg.org ships source only</TextLink>; builds come from
        others.
      </>
    ),
    converts: "Almost any video or audio format, remux without re-encoding, frames to images.",
    batch: "Shell loops you write yourself.",
    shortfalls:
      "No built-in graphical interface. Flags differ per codec, and a typo can leave an empty file.",
  },
];

export const Route = createFileRoute("/_site/permute-alternative")({
  head: permuteAlternativeHead,
  component: PermuteAlternative,
});

function PermuteAlternative() {
  return (
    <article className={cx(siteColumn, "pt-10 pb-20 md:pt-14")}>
      <p className="font-mono text-xs/4 text-ink-2 uppercase">Compared</p>
      <header className="mt-3 flex max-w-[720px] flex-col gap-4">
        <h1 className="text-[34px]/10 font-semibold tracking-[-0.03em] text-balance md:text-[44px]/12">
          {page.heading}
        </h1>
        <div className="flex flex-col gap-4 text-[17px]/[27px] text-pretty text-ink-2">
          <p>
            Keep Permute if you only use a Mac on macOS 26 and want a polished $14.99 app that also
            trims, crops, transcribes and reads text in images. Pick convt if you also need Office
            documents, Windows or Linux, or one command that converts a folder and its subfolders,
            for $39 once.
          </p>
          <p>
            For free, Shutter Encoder is the closest match for video and audio, and Adapter is the
            simplest. Below: when to look past Permute, five alternatives in the same format, and
            where Permute still wins.
          </p>
        </div>
        <p className="text-[13px]/5 text-ink-2">
          Versions and prices checked on <time dateTime="2026-12-07">{CHECKED}</time>
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href={downloadUrl}
            className={cx(
              "btn-primary inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm/4.5 font-medium",
              focusRing,
            )}
          >
            Get convt
          </a>
          <TextLink href="#compare">Compare the six</TextLink>
        </div>
      </header>

      <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,720px)_220px] lg:justify-between">
        <div className="flex min-w-0 flex-col gap-16">
          <GuideSection
            id="compare"
            title="Permute and five alternatives side by side"
            source={
              <Checked how="docs">
                From each tool&apos;s own site, App Store page and release page on {CHECKED}; links
                in each block below.
              </Checked>
            }
          >
            <div
              role="region"
              aria-label="Permute and five alternatives compared"
              tabIndex={0}
              className={cx(
                "overflow-x-auto rounded-2xl shadow-[inset_0_0_0_1px_var(--line)] [scrollbar-width:thin]",
                focusRing,
              )}
            >
              <table className="w-full min-w-[640px] border-collapse text-left text-[14px]/5">
                <thead className="bg-sunken text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Tool
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Price
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Runs on
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Converts
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {rows.map(([tool, price, platforms, converts]) => (
                    <tr key={tool}>
                      <th scope="row" className="px-4 py-3 font-medium">
                        {tool}
                      </th>
                      <td className="px-4 py-3 text-ink-2">{price}</td>
                      <td className="px-4 py-3 text-ink-2">{platforms}</td>
                      <td className="px-4 py-3">{converts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GuideSection>

          <GuideSection
            id="switch"
            title="When should you look past Permute?"
            source={
              <Checked how="docs">
                From <TextLink href={permuteSite}>Permute&apos;s site</TextLink> and its{" "}
                <TextLink href={permuteAppStore}>App Store page</TextLink> on {CHECKED}.
              </Checked>
            }
          >
            <Prose>
              <p>
                When your files or your computers go beyond one modern Mac. Permute is good at what
                it does, and these are the cases it doesn&apos;t cover:
              </p>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>
                  <strong className="font-semibold">You also use Windows or Linux.</strong> Permute
                  is Mac only. convt, Shutter Encoder, HandBrake and FFmpeg run on all three, and
                  Adapter on Mac and Windows.
                </li>
                <li>
                  <strong className="font-semibold">Your Mac isn&apos;t on macOS 26.</strong>{" "}
                  Permute 4 needs macOS 26 on Apple silicon. Buying from the developer&apos;s site
                  also gets you a Permute 3 code for macOS 11 to 15; the App Store sells Permute 4
                  on its own. convt needs macOS 13 or later on Apple silicon, so on an Intel Mac
                  look at Adapter, HandBrake or the Intel installer in{" "}
                  <TextLink href={shutterEncoderMacArchive}>
                    Shutter Encoder&apos;s archive
                  </TextLink>{" "}
                  instead.
                </li>
                <li>
                  <strong className="font-semibold">You convert Word, Excel or PowerPoint.</strong>{" "}
                  Permute lists video, audio, images, PDFs and text, and no Office formats. convt
                  turns them into PDFs.
                </li>
                <li>
                  <strong className="font-semibold">
                    You want a script or a whole folder tree.
                  </strong>{" "}
                  Permute has drop zones, presets and automation inside the app, and its site names
                  no command-line tool. convt converts a folder and its subfolders in one command
                  and keeps the folder layout.
                </li>
              </ul>
              <p>
                If you convert a few media files at a time on a current Mac, none of these apply,
                and Permute is probably still the right tool.
              </p>
            </Prose>
          </GuideSection>

          <GuideSection id="tools" title="Five Permute alternatives">
            <Prose>
              <p>
                Each block has the same fields, so you can compare them line by line. For what
                Finder, Preview and QuickTime convert for free, see the{" "}
                <TextLink href={macFileConverter.path}>Mac file converter</TextLink> page.
              </p>
            </Prose>
            {tools.map((tool) => (
              <ToolBlock key={tool.name} tool={tool} />
            ))}
          </GuideSection>

          <GuideSection
            id="permute-better"
            title="Where Permute is better"
            source={
              <Checked how="docs">
                From <TextLink href={permuteSite}>Permute&apos;s site</TextLink> on {CHECKED}.
              </Checked>
            }
          >
            <Prose>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>
                  It costs less: $14.99 once (tax extra) for up to 3 activations, against $39 for
                  convt.
                </li>
                <li>
                  It edits as well as converts: trim, crop, resize, rotate, change speed and volume,
                  and add subtitles from SRT files or extra audio tracks. Of those, convt 0.5.0 only
                  resizes (a video height or an image&apos;s longest side).
                </li>
                <li>
                  OCR, transcription to subtitles and text to speech, all on your Mac, plus a
                  metadata editor for input and output files.
                </li>
                <li>ProRes output and a large library of format presets.</li>
                <li>
                  You can buy it from the developer, on the Mac App Store or as part of a Setapp
                  subscription, and there&apos;s a free trial.
                </li>
              </ul>
            </Prose>
          </GuideSection>

          <GuideSection
            id="convt"
            title="The same jobs in convt"
            source={
              <Checked how="tested">Run on convt 0.5.0, the current release, on {CHECKED}.</Checked>
            }
          >
            <Prose>
              <p>
                A MOV to MP4, a WAV to MP3, a PNG to WebP and a video to an animated GIF are one
                command each:
              </p>
            </Prose>
            <Commands
              label="Terminal"
              commands={[
                "convt clip.mov --to mp4",
                "convt talk.wav --to mp3",
                "convt photo.png --to webp",
                "convt clip.mov --to gif",
              ]}
            />
            <Output label="Output, convt 0.5.0">
              {`clip.mov -> ./clip.mp4
talk.wav -> ./talk.mp3
photo.png -> ./photo.webp
clip.mov -> ./clip.gif`}
            </Output>
            <Prose>
              <p>
                A whole folder, subfolders included, into a separate <Code>mp4</Code> folder with
                the same layout:
              </p>
            </Prose>
            <Commands label="Terminal" commands={["convt videos --to mp4 -r -o mp4"]} />
            <Output label="Output, convt 0.5.0">
              {`videos/2025/x.mov -> mp4/2025/x.mp4
videos/a.MOV -> mp4/a.mp4
2 converted, 0 failed`}
            </Output>
            <Prose>
              <p>
                In Finder, the same conversions are a right-click: select the files, choose Convert
                with convt, pick a format. More examples, including Word to PDF and PDF pages to
                PNG, are on the{" "}
                <TextLink href={commandLineConverter.path}>command-line page</TextLink>. On a Mac,
                Homebrew installs the app and the <Code>convt</Code> command:
              </p>
            </Prose>
            <Commands label="Homebrew" commands={homebrewCommands} />
            <aside className="flex flex-col gap-5 rounded-2xl bg-panel p-6 shadow-[inset_0_0_0_1px_var(--line)] sm:flex-row sm:items-center sm:justify-between sm:gap-8">
              <div className="flex flex-col gap-1.5 text-[14px]/[22px] text-ink-2">
                <p className="text-[16px]/6 font-semibold text-ink">
                  convt for Mac, Windows and Linux
                </p>
                <p>
                  Video, audio, images and documents, from Finder or Terminal. $39 once. Local
                  conversions never leave your computer.
                </p>
              </div>
              <a
                href={downloadUrl}
                className={cx(
                  "btn-primary inline-flex shrink-0 items-center justify-center rounded-lg px-4 py-2.5 text-sm/4.5 font-medium",
                  focusRing,
                )}
              >
                Get convt
              </a>
            </aside>
          </GuideSection>

          <GuideSection id="faq" title="Questions">
            <dl className="flex flex-col gap-6">
              {permuteAlternativeFaq.map((item) => (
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

function ToolBlock({ tool }: { tool: Tool }) {
  const id = `tool-${tool.name.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="text-[19px]/7 font-semibold tracking-[-0.01em]">
        <TextLink href={tool.href}>{tool.name}</TextLink>
      </h3>
      <FactList
        facts={[
          [`${tool.name} is best for`, tool.bestFor],
          [`${tool.name} price`, tool.price],
          [`${tool.name} runs on`, tool.platforms],
          [`${tool.name} converts`, tool.converts],
          [`${tool.name} batches`, tool.batch],
          [`Where ${tool.name} falls short`, tool.shortfalls],
        ]}
      />
    </section>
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
