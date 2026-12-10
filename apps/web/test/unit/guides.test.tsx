import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

import { GuideArticle } from "#/components/site/guide";

import { guideDownloadUrl, guideHead, guidePath, guides, relatedGuides } from "#/lib/guides";
import { comparisonPages } from "#/lib/landing-pages";
import { Route as BatchHeicToJpgWindows } from "../../src/routes/_site/guides/batch-heic-to-jpg-windows";
import { Route as HeicToJpgMac } from "../../src/routes/_site/guides/heic-to-jpg-mac";
import { Route as GuidesIndex } from "../../src/routes/_site/guides/index";
import { Route as MkvToMp4Mac } from "../../src/routes/_site/guides/mkv-to-mp4-mac";
import { Route as MovToMp4Mac } from "../../src/routes/_site/guides/mov-to-mp4-mac";
import { Route as Mp4FlacWavToMp3Mac } from "../../src/routes/_site/guides/mp4-flac-wav-to-mp3-mac";
import { Route as PdfToPngMacWindows } from "../../src/routes/_site/guides/pdf-to-png-mac-windows";
import { Route as SvgToPngMac } from "../../src/routes/_site/guides/svg-to-png-mac";
import { Route as WebpToPngJpg } from "../../src/routes/_site/guides/webp-to-png-jpg";

test("every listed guide has a route file", () => {
  for (const guide of guides) {
    expect(
      existsSync(new URL(`../../src/routes/_site/guides/${guide.slug}.tsx`, import.meta.url)),
    ).toBe(true);
  }
});

test("a guide's head is an article with its canonical URL and Article JSON-LD", () => {
  const head = guideHead("heic-to-jpg-mac");
  expect(head.links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/heic-to-jpg-mac",
  });
  expect(head.meta).toContainEqual({ property: "og:type", content: "article" });
  const data: unknown = JSON.parse(head.scripts[0].children);
  expect(data).toMatchObject({
    "@graph": [
      { "@type": "TechArticle", headline: "How to convert HEIC to JPG on a Mac" },
      { "@type": "BreadcrumbList" },
      { "@type": "Organization" },
    ],
  });
});

test("the HEIC guide's download link carries the guide campaign", () => {
  expect(guidePath("heic-to-jpg-mac")).toBe("/guides/heic-to-jpg-mac");
  expect(guideDownloadUrl("heic-to-jpg-mac")).toBe(
    "/download?utm_source=convt_guides&utm_medium=organic&utm_campaign=heic-to-jpg-mac",
  );
  const Page = HeicToJpgMac.options.component;
  if (!Page) throw new Error("guide route has no component");
  const html = renderToStaticMarkup(<Page />);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=heic-to-jpg-mac",
  ]);
});

test("the Windows HEIC guide tags its download links and prints the tested command", () => {
  const head = guideHead("batch-heic-to-jpg-windows");
  expect(head.links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/batch-heic-to-jpg-windows",
  });
  const Page = BatchHeicToJpgWindows.options.component;
  if (!Page) throw new Error("guide route has no component");
  const html = renderToStaticMarkup(<Page />);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=batch-heic-to-jpg-windows",
  ]);
  expect(html).toContain(
    "&amp; &quot;$env:LOCALAPPDATA\\Programs\\convt\\convt.exe&quot; iPhone --to jpg -r -o jpg",
  );
  expect(html).toContain("cd $HOME\\Pictures");
  expect(html).toContain('href="/guides/heic-to-jpg-mac"');
});

function renderGuide(
  route:
    | typeof HeicToJpgMac
    | typeof BatchHeicToJpgWindows
    | typeof MovToMp4Mac
    | typeof WebpToPngJpg
    | typeof PdfToPngMacWindows
    | typeof Mp4FlacWavToMp3Mac
    | typeof SvgToPngMac
    | typeof MkvToMp4Mac,
) {
  const Page = route.options.component;
  if (!Page) throw new Error("guide route has no component");
  return renderToStaticMarkup(<Page />);
}

test("the MOV to MP4 guide prints the tested remux and folder commands", () => {
  const head = guideHead("mov-to-mp4-mac");
  expect(head.links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/mov-to-mp4-mac",
  });
  expect(head.meta).toContainEqual({
    title: "How to convert MOV to MP4 on Mac: 4 local ways (QuickTime)",
  });
  expect(head.meta).toContainEqual({
    property: "article:modified_time",
    content: "2026-12-10",
  });
  const html = renderGuide(MovToMp4Mac);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=mov-to-mp4-mac",
  ]);
  expect(html).toContain("ffmpeg -i input.mov -c copy -movflags +faststart output.mp4");
  expect(html).toContain("convt videos --to mp4 -r -o mp4");
  expect(html).toContain("convt clip.mov --to mp4 --video-height 720 -q 60");
  expect(html).toContain("-preset medium -pix_fmt yuv420p -c:a aac");
  expect(html).toContain(
    `find . -maxdepth 1 -iname &quot;*.mov&quot; -exec sh -c &#x27;ffmpeg -i &quot;$1&quot; -c copy &quot;\${1%.*}.mp4&quot;&#x27; _ {} \\;`,
  );
});

test("the WebP guide tags its download link and prints the tested folder commands", () => {
  expect(guideHead("webp-to-png-jpg").links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/webp-to-png-jpg",
  });
  const html = renderGuide(WebpToPngJpg);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=webp-to-png-jpg",
  ]);
  expect(html).toContain("convt images --to png -r -o png");
  expect(html).toContain("convt images --to jpg -r -o jpg");
  expect(html).toContain('href="/guides/heic-to-jpg-mac"');
});

const guideRoutes = {
  "heic-to-jpg-mac": HeicToJpgMac,
  "batch-heic-to-jpg-windows": BatchHeicToJpgWindows,
  "mov-to-mp4-mac": MovToMp4Mac,
  "webp-to-png-jpg": WebpToPngJpg,
  "pdf-to-png-mac-windows": PdfToPngMacWindows,
  "mp4-flac-wav-to-mp3-mac": Mp4FlacWavToMp3Mac,
  "svg-to-png-mac": SvgToPngMac,
  "mkv-to-mp4-mac": MkvToMp4Mac,
} satisfies Record<(typeof guides)[number]["slug"], unknown>;

/** A guide's tagged download link as it appears in rendered markup. */
const downloadHref = (slug: (typeof guides)[number]["slug"]) =>
  `href="${guideDownloadUrl(slug).replaceAll("&", "&amp;")}"`;

test("every guide offers its download above the first section and in the side rail", () => {
  for (const guide of guides) {
    const html = renderGuide(guideRoutes[guide.slug]);
    const href = downloadHref(guide.slug);
    const firstSection = html.indexOf("<section");
    expect(firstSection).toBeGreaterThan(0);
    expect(html.slice(0, firstSection)).toContain(href);
    expect(html.slice(0, firstSection)).toContain('href="/#pricing"');
    const rail = html.split('aria-label="On this page"')[1] ?? "";
    expect(rail).toContain(href);
    // The jump link only points at a section that exists.
    if (html.includes('href="#convt"')) expect(html).toContain('id="convt"');
    expect(html.slice(0, firstSection)).toContain('href="#convt"');
  }
});

test("a guide without a convt section gets no jump link to one", () => {
  const html = renderToStaticMarkup(
    <GuideArticle guide={guides[0]} lead="Lead." sections={[{ id: "compare", title: "Compare" }]}>
      <section id="compare">Body</section>
    </GuideArticle>,
  );
  expect(html).not.toContain('href="#convt"');
  expect(html).toContain(downloadHref(guides[0].slug));
});

test("every guide links to every other guide, same kind of file first", () => {
  for (const guide of guides) {
    const html = renderGuide(guideRoutes[guide.slug]);
    expect(html).toContain("Related guides");
    for (const other of guides) {
      if (other.slug === guide.slug) continue;
      expect(html).toContain(`href="/guides/${other.slug}"`);
    }
  }
  // The Mac HEIC guide lists the other image guides before the video one, unlike catalog order.
  expect(relatedGuides(guides[0]).map((g) => g.slug)).toEqual([
    "batch-heic-to-jpg-windows",
    "webp-to-png-jpg",
    "svg-to-png-mac",
    "mov-to-mp4-mac",
    "pdf-to-png-mac-windows",
    "mp4-flac-wav-to-mp3-mac",
    "mkv-to-mp4-mac",
  ]);
  const related = renderGuide(HeicToJpgMac).split("Related guides")[1] ?? "";
  expect([...related.matchAll(/href="\/guides\/([^"]+)"/g)].map((m) => m[1])).toEqual([
    "batch-heic-to-jpg-windows",
    "webp-to-png-jpg",
    "svg-to-png-mac",
    "mov-to-mp4-mac",
    "pdf-to-png-mac-windows",
    "mp4-flac-wav-to-mp3-mac",
    "mkv-to-mp4-mac",
  ]);
  // The MOV guide lists the other video guide first.
  expect(relatedGuides(guides[2]).map((g) => g.slug)).toEqual([
    "mkv-to-mp4-mac",
    "heic-to-jpg-mac",
    "batch-heic-to-jpg-windows",
    "webp-to-png-jpg",
    "pdf-to-png-mac-windows",
    "mp4-flac-wav-to-mp3-mac",
    "svg-to-png-mac",
  ]);
  expect(relatedGuides(guides[3]).map((g) => g.slug)).toEqual([
    "heic-to-jpg-mac",
    "batch-heic-to-jpg-windows",
    "svg-to-png-mac",
    "mov-to-mp4-mac",
    "pdf-to-png-mac-windows",
    "mp4-flac-wav-to-mp3-mac",
    "mkv-to-mp4-mac",
  ]);
});

test("the PDF guide tags its download link and prints the tested page and folder commands", () => {
  const head = guideHead("pdf-to-png-mac-windows");
  expect(head.links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/pdf-to-png-mac-windows",
  });
  const html = renderGuide(PdfToPngMacWindows);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=pdf-to-png-mac-windows",
  ]);
  expect(html).toContain("convt report.pdf --to png --pages 2 --dpi 300");
  expect(html).toContain("convt docs --to png -r -o png");
  expect(html).toContain(
    "&amp; &quot;$env:LOCALAPPDATA\\Programs\\convt\\convt.exe&quot; docs --to png -r -o png",
  );
  expect(html).toContain(
    "&amp; &quot;$env:LOCALAPPDATA\\Programs\\convt\\convt.exe&quot; report.pdf --to png",
  );
  // A documents guide lists the other guides after it, in catalog order.
  expect(relatedGuides(guides[4]).map((g) => g.slug)).toEqual([
    "heic-to-jpg-mac",
    "batch-heic-to-jpg-windows",
    "mov-to-mp4-mac",
    "webp-to-png-jpg",
    "mp4-flac-wav-to-mp3-mac",
    "svg-to-png-mac",
    "mkv-to-mp4-mac",
  ]);
});

test("the MP3 guide tags its download link and prints the tested file, folder and bitrate commands", () => {
  expect(guideHead("mp4-flac-wav-to-mp3-mac").links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/mp4-flac-wav-to-mp3-mac",
  });
  const html = renderGuide(Mp4FlacWavToMp3Mac);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=mp4-flac-wav-to-mp3-mac",
  ]);
  expect(html).toContain("convt talk.mp4 --to mp3");
  expect(html).toContain("convt Music --to mp3 -r -o mp3");
  expect(html).toContain("convt demo.wav --to mp3 --audio-bitrate 320");
  expect(html).toContain(
    "&amp; &quot;$env:LOCALAPPDATA\\Programs\\convt\\convt.exe&quot; Music --to mp3 -r -o mp3",
  );
  // The only audio guide: every other guide comes after it, in catalog order.
  expect(relatedGuides(guides[5]).map((g) => g.slug)).toEqual([
    "heic-to-jpg-mac",
    "batch-heic-to-jpg-windows",
    "mov-to-mp4-mac",
    "webp-to-png-jpg",
    "pdf-to-png-mac-windows",
    "svg-to-png-mac",
    "mkv-to-mp4-mac",
  ]);
});

test("the SVG guide tags its download link and prints the tested size, background and folder commands", () => {
  expect(guideHead("svg-to-png-mac").links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/svg-to-png-mac",
  });
  const html = renderGuide(SvgToPngMac);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=svg-to-png-mac",
  ]);
  expect(html).toContain("convt logo.svg --to png");
  expect(html).toContain("convt icon.svg --to png --dpi 1200 --max-size 256");
  expect(html).toContain("convt icons --to png -r -o png --dpi 192");
  expect(html).toContain("qlmanage -t -s 1000 -o . logo.svg");
  expect(html).toContain(
    "&amp; &quot;$env:LOCALAPPDATA\\Programs\\convt\\convt.exe&quot; icons --to png -r -o png --dpi 192",
  );
  expect(html).toContain('href="/command-line-file-converter"');
  // An image guide: the other image guides first, then the rest in catalog order.
  expect(relatedGuides(guides[6]).map((g) => g.slug)).toEqual([
    "heic-to-jpg-mac",
    "batch-heic-to-jpg-windows",
    "webp-to-png-jpg",
    "mov-to-mp4-mac",
    "pdf-to-png-mac-windows",
    "mp4-flac-wav-to-mp3-mac",
    "mkv-to-mp4-mac",
  ]);
});

test("the MKV guide tags its download link and prints the tested remux, audio, re-encode and folder commands", () => {
  expect(guideHead("mkv-to-mp4-mac").links).toContainEqual({
    rel: "canonical",
    href: "https://convt.app/guides/mkv-to-mp4-mac",
  });
  const html = renderGuide(MkvToMp4Mac);
  const downloads = new Set([...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]));
  expect([...downloads]).toEqual([
    "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=mkv-to-mp4-mac",
  ]);
  expect(html).toContain(
    "ffmpeg -i input.mkv -map 0:v -map &quot;0:a?&quot; -map &quot;0:s?&quot; -c copy -c:s mov_text -movflags +faststart output.mp4",
  );
  expect(html).toContain("-c copy -c:s mov_text -tag:v hvc1 -movflags +faststart output.mp4");
  expect(html).toContain("-c:v copy -c:a aac -b:a 192k -c:s mov_text");
  expect(html).toContain(
    "-map 0:v:0 -map &quot;0:a?&quot; -map &quot;0:s?&quot; -c:v libx264 -crf 20 -preset medium",
  );
  expect(html).toContain("convt videos --to mp4 -r -o mp4");
  expect(html).toContain(
    "&amp; &quot;$env:LOCALAPPDATA\\Programs\\convt\\convt.exe&quot; Videos --to mp4 -r -o mp4",
  );
  expect(html).toContain('href="/guides/mov-to-mp4-mac#smaller"');
  // A video guide: the MOV guide first, then the rest in catalog order.
  expect(relatedGuides(guides[7]).map((g) => g.slug)[0]).toBe("mov-to-mp4-mac");
});

test("/guides links every guide and every comparison page", () => {
  const Page = GuidesIndex.options.component;
  if (!Page) throw new Error("/guides has no component");
  const html = renderToStaticMarkup(<Page />);
  for (const guide of guides) expect(html).toContain(`href="${guidePath(guide.slug)}"`);
  expect(comparisonPages.map((page) => page.path)).toEqual([
    "/handbrake-alternative",
    "/cloudconvert-alternative",
    "/permute-alternative",
  ]);
  for (const page of comparisonPages) expect(html).toContain(`href="${page.path}"`);
});
