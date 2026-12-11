import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { cx, focusRing } from "#/components/app/ui";
import { Checked, Code, Commands, GuideSection, Output, Prose } from "#/components/site/guide";
import { ImageConverter } from "#/components/site/image-converter";
import { TextLink, siteColumn } from "#/components/site/layout";
import { guidePath } from "#/lib/guides";
import {
  imageConverterFaq,
  imageConverterTool,
  imageConverterToolDownloadUrl,
  imageConverterToolHead,
} from "#/lib/landing-pages";
import { prices, routes } from "#/lib/site";

// A free converter for one image at a time. The work happens in components/site/image-converter:
// the browser decodes the file, draws it on a <canvas> and encodes PNG, JPG or WebP, with no
// network request. The convt command and its output below are the ones the CloudConvert page
// prints, from a run of the released convt 0.5.0 Linux CLI.

const page = imageConverterTool;
const downloadUrl = imageConverterToolDownloadUrl;

const sections = [
  { id: "private", title: "How it stays private" },
  { id: "limits", title: "What it can't do" },
  { id: "folders", title: "Folders, HEIC and video" },
  { id: "built-in", title: "Built-in tools" },
  { id: "faq", title: "Questions" },
];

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
        Need whole folders, a right-click in Finder, HEIC photos, video or PDFs? convt does them on
        your computer for ${prices.desktop} once. Local conversions never leave your computer.
      </p>
      <a href={downloadUrl} className={primaryButton}>
        Get convt
      </a>
    </aside>
  );
}

export const Route = createFileRoute("/_site/tools/image-converter")({
  head: imageConverterToolHead,
  component: ImageConverterPage,
});

function ImageConverterPage() {
  return (
    <article className={cx(siteColumn, "pt-10 pb-20 md:pt-14")}>
      <p className="font-mono text-xs/4 text-ink-2 uppercase">Free tool</p>
      <header className="mt-3 flex max-w-[720px] flex-col gap-4">
        <h1 className="text-[34px]/10 font-semibold tracking-[-0.03em] text-balance md:text-[44px]/12">
          {page.heading}
        </h1>
        <p className="text-[17px]/[27px] text-pretty text-ink-2">
          Turn a PNG, JPG, WebP, AVIF, GIF, BMP or SVG image into PNG, JPG or WebP on this page.
          Your browser does the conversion, so the file is never uploaded. It's free and needs no
          account.
        </p>
      </header>

      <div className="mt-8 max-w-[720px]">
        <ImageConverter upsell={<Upsell />} />
      </div>

      <div className="mt-14 grid gap-12 lg:grid-cols-[minmax(0,720px)_220px] lg:justify-between">
        <div className="flex min-w-0 flex-col gap-16">
          <GuideSection id="private" title="How does it convert without uploading?">
            <Prose>
              <p>
                The page reads the file you pick with your browser's own image decoder, draws it on
                a canvas and saves the canvas as a new file. All of that runs in this tab.
                Converting needs no network connection, and the image never leaves your browser.
              </p>
              <p>You can check it yourself:</p>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>
                  Open your browser's developer tools, go to the Network tab and convert an image.
                  Your image isn't in any request.
                </li>
                <li>
                  Or load this page, turn off Wi-Fi, and convert. It still works, because nothing
                  needs a server.
                </li>
              </ul>
            </Prose>
          </GuideSection>

          <GuideSection id="limits" title="What it can't do">
            <Prose>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>
                  <strong className="font-semibold">One file at a time.</strong> Drop a new image to
                  replace the last one.
                </li>
                <li>
                  <strong className="font-semibold">HEIC photos</strong> from an iPhone open only in
                  browsers that can display HEIC. If yours can't, the tool says so. The{" "}
                  <TextLink href={guidePath("heic-to-jpg-mac")}>HEIC to JPG on a Mac</TextLink>{" "}
                  guide covers the built-in ways.
                </li>
                <li>
                  <strong className="font-semibold">Animated GIF and WebP</strong> become a still
                  image of the first frame.
                </li>
                <li>
                  <strong className="font-semibold">Photo metadata</strong> such as the date, camera
                  and GPS location isn't copied to the new file.
                </li>
                <li>
                  <strong className="font-semibold">WebP output</strong> depends on the browser. If
                  yours can't save WebP, the tool tells you, and PNG or JPG still work.
                </li>
                <li>
                  <strong className="font-semibold">JPG has no transparency.</strong> Transparent
                  areas turn white.
                </li>
              </ul>
            </Prose>
          </GuideSection>

          <GuideSection id="folders" title="Converting folders, HEIC and video">
            <Prose>
              <p>
                For more than one image, use convt, the desktop app this page comes from.
                Right-click files or folders in Finder on a Mac, or run the <Code>convt</Code>{" "}
                command on Mac, Windows or Linux. It reads HEIC, TIFF, ICO, OpenEXR and{" "}
                <TextLink href={routes.formats}>many more formats</TextLink>, and converts video,
                audio, PDFs and Office files too. This command converts a folder of images and its
                subfolders to WebP:
              </p>
            </Prose>
            <Commands label="Terminal" commands={["convt Photos --to webp -r -o webp"]} />
            <Output label="Output, convt 0.5.0">
              {`Photos/a.png -> webp/a.webp
Photos/2026/b.png -> webp/2026/b.webp
2 converted, 0 failed`}
            </Output>
            <Prose>
              <p>
                convt costs ${prices.desktop} once for the app and the command. The{" "}
                <TextLink href={routes.cloudconvertAlternative}>CloudConvert alternatives</TextLink>{" "}
                page compares it with browser and online converters. Planning a video export? Use
                the{" "}
                <TextLink href={routes.videoSizeCalculator}>video file size calculator</TextLink>.
              </p>
            </Prose>
            <div>
              <a href={downloadUrl} className={primaryButton}>
                Get convt
              </a>
            </div>
          </GuideSection>

          <GuideSection
            id="built-in"
            title="Converting images with built-in tools"
            source={
              <Checked how="docs">
                Mac steps from Apple's guides{" "}
                <TextLink href="https://support.apple.com/guide/preview/convert-image-file-types-prvw1012/mac">
                  Convert image file types using Preview
                </TextLink>{" "}
                and{" "}
                <TextLink href="https://support.apple.com/guide/mac-help/perform-quick-actions-in-the-finder-on-mac-mchl97ff9142/mac">
                  Perform quick actions in the Finder
                </TextLink>
                .
              </Checked>
            }
          >
            <Prose>
              <p>Your computer can also convert one image without any website:</p>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                <li>
                  <strong className="font-semibold">Mac:</strong> open the image in Preview and use
                  File › Export, or right-click it in Finder and pick Quick Actions › Convert Image.
                  The <TextLink href={guidePath("webp-to-png-jpg")}>WebP to PNG or JPG</TextLink>{" "}
                  and <TextLink href={guidePath("svg-to-png-mac")}>SVG to PNG on a Mac</TextLink>{" "}
                  guides go step by step.
                </li>
                <li>
                  <strong className="font-semibold">Windows:</strong> open the image in Paint and
                  use File › Save as. The{" "}
                  <TextLink href={guidePath("batch-heic-to-jpg-windows")}>
                    batch HEIC to JPG on Windows
                  </TextLink>{" "}
                  guide covers whole folders.
                </li>
              </ul>
            </Prose>
          </GuideSection>

          <GuideSection id="faq" title="Questions">
            <dl className="flex flex-col gap-6">
              {imageConverterFaq.map((item) => (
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
