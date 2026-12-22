import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { footerColumns } from "#/components/site/links";
import {
  videoSizeCalculatorFaq,
  videoSizeCalculatorTool,
  videoSizeCalculatorToolHead,
} from "#/lib/landing-pages";
import { llmsTxt } from "#/lib/llms";
import { SITE_ORIGIN } from "#/lib/site";
import { sitemapEntries } from "#/lib/sitemap";
import {
  CONTAINER_OVERHEAD_RATIO,
  calculateTargetBitrate,
  estimateVideoSize,
  formatBinarySize,
  formatBitrate,
  formatDecimalSize,
  formatDuration,
  parseNonNegativeNumber,
  totalSeconds,
} from "#/lib/video-size-calculator";
import { Route as GuidesRoute } from "#/routes/_site/guides/index";
import { Route as HandbrakeRoute } from "#/routes/_site/handbrake-alternative";
import { Route as ImageConverterRoute } from "#/routes/_site/tools/image-converter";
import { Route } from "#/routes/_site/tools/video-file-size-calculator";

const url = `${SITE_ORIGIN}${videoSizeCalculatorTool.path}`;

function render(route: { options: { component?: React.ComponentType } }) {
  const Component = route.options.component;
  if (!Component) throw new Error("route has no component");
  return renderToStaticMarkup(<Component />);
}

test("size estimation matches exact stream math plus 2% container overhead", () => {
  // 10 minutes at 8 Mbps video + 0 kbps audio = 600 MB raw, 612 MB with 2% overhead
  const est = estimateVideoSize({ durationSeconds: 600, videoMbps: 8, audioKbps: 0 });
  expect(est.kind).toBe("ok");
  if (est.kind !== "ok") return;
  expect(est.videoBytes).toBe(600_000_000);
  expect(est.audioBytes).toBe(0);
  expect(est.overheadBytes).toBeCloseTo(600_000_000 * CONTAINER_OVERHEAD_RATIO, 4);
  expect(est.totalBytes).toBeCloseTo(612_000_000, 4);
  expect(est.bytesPerMinute).toBeCloseTo(61_200_000, 4);
  expect(formatDecimalSize(est.totalBytes)).toBe("612 MB");
  expect(formatBinarySize(est.totalBytes)).toBe("584 MiB");
});

test("target bitrate calculation reserves container overhead and never overshoots target", () => {
  // 2 minutes (120 s) under 25 MB (Gmail) with 128 kbps audio
  const rec = calculateTargetBitrate({ durationSeconds: 120, targetSizeMb: 25, audioKbps: 128 });
  expect(rec.kind).toBe("ok");
  if (rec.kind !== "ok") return;
  expect(rec.videoKbps).toBeGreaterThan(1400);
  expect(rec.videoKbps).toBeLessThan(1600);
  expect(rec.estimatedBytes).toBeLessThanOrEqual(25_000_000);
  expect(formatBitrate(rec.videoKbps)).toContain("Mbps");
});

test("target bitrate reports when audio alone exceeds the target size", () => {
  // 2 hours (7200 s) at 128 kbps audio is ~115 MB raw, well over a 10 MB cap
  const rec = calculateTargetBitrate({ durationSeconds: 7200, targetSizeMb: 10, audioKbps: 128 });
  expect(rec.kind).toBe("audio-exceeds-target");
});

test("boundary parsers reject negative, blank, NaN and zero-duration inputs", () => {
  expect(parseNonNegativeNumber("")).toBeNull();
  expect(parseNonNegativeNumber("  ")).toBeNull();
  expect(parseNonNegativeNumber("-5")).toBeNull();
  expect(parseNonNegativeNumber("abc")).toBeNull();
  expect(parseNonNegativeNumber("0")).toBe(0);
  expect(parseNonNegativeNumber("4.5")).toBe(4.5);

  expect(totalSeconds({ hours: 1, minutes: 2, seconds: 3 })).toBe(3723);
  expect(totalSeconds({ hours: -1, minutes: 0, seconds: 0 })).toBeNull();
  expect(estimateVideoSize({ durationSeconds: 0, videoMbps: 8, audioKbps: 128 }).kind).toBe(
    "invalid",
  );
  expect(estimateVideoSize({ durationSeconds: 60, videoMbps: 0, audioKbps: 0 }).kind).toBe(
    "invalid",
  );
  expect(
    calculateTargetBitrate({ durationSeconds: 60, targetSizeMb: 0, audioKbps: 128 }).kind,
  ).toBe("invalid");
  expect(estimateVideoSize({ durationSeconds: 1e303, videoMbps: 8, audioKbps: 128 }).kind).toBe(
    "invalid",
  );
  expect(
    calculateTargetBitrate({ durationSeconds: 60, targetSizeMb: 1e304, audioKbps: 128 }).kind,
  ).toBe("invalid");
  expect(
    calculateTargetBitrate({ durationSeconds: 1e304, targetSizeMb: 1e304, audioKbps: 128 }).kind,
  ).toBe("invalid");
  expect(
    calculateTargetBitrate({ durationSeconds: 0.001, targetSizeMb: 1e300, audioKbps: 0 }).kind,
  ).toBe("invalid");
  expect(formatDuration(30)).toBe("30 sec");
  expect(formatDuration(300)).toBe("5 min");
  expect(formatDuration(3600)).toBe("1 hr");
  expect(formatDuration(3725)).toBe("1h 02m 05s");
});

test("/tools/video-file-size-calculator head has a concise title, canonical and WebApplication + FAQ JSON-LD", () => {
  expect(videoSizeCalculatorTool.title.length).toBeLessThanOrEqual(60);
  const head = videoSizeCalculatorToolHead();
  expect(head.meta).toContainEqual({ title: videoSizeCalculatorTool.title });
  expect(head.links).toContainEqual({ rel: "canonical", href: url });
  const data: unknown = JSON.parse(head.scripts[0].children);
  expect(data).toMatchObject({
    "@context": "https://schema.org",
    "@graph": expect.arrayContaining([
      expect.objectContaining({ "@type": "WebPage", url }),
      expect.objectContaining({
        "@type": "WebApplication",
        offers: expect.objectContaining({ price: "0" }),
      }),
      expect.objectContaining({ "@type": "BreadcrumbList" }),
      expect.objectContaining({ "@type": "Organization" }),
      expect.objectContaining({
        "@type": "FAQPage",
        mainEntity: videoSizeCalculatorFaq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      }),
    ]),
  });
});

test("the calculator page renders the tool, every FAQ answer verbatim, tagged download link and honest convt scope", () => {
  const html = render(Route);
  expect(html).toContain("Estimate file size");
  expect(html).toContain("Find bitrate for target size");
  expect(html).toContain("Estimated file size");
  const text = html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  for (const item of videoSizeCalculatorFaq) {
    expect(text).toContain(item.q);
    expect(text).toContain(item.a);
  }
  const downloads = [...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]);
  expect(downloads.length).toBeGreaterThan(0);
  for (const href of downloads) {
    expect(href).toBe(
      "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=video-file-size-calculator",
    );
  }
  // Never imply convt 0.5.0 compresses MP4 to MP4
  expect(text).toContain("does not compress an MP4 into a smaller MP4");
});

test("the calculator page is in the sitemap, llms.txt, footer, /guides, /handbrake-alternative and /tools/image-converter", () => {
  const entry = sitemapEntries.find((e) => e.path === videoSizeCalculatorTool.path);
  expect(entry?.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(llmsTxt).toContain(`(${url})`);
  const hrefs = footerColumns.flatMap((column) => column.links.map((link) => link.href));
  expect(hrefs).toContain(videoSizeCalculatorTool.path);
  expect(render(GuidesRoute)).toContain(`href="${videoSizeCalculatorTool.path}"`);
  expect(render(HandbrakeRoute)).toContain(`href="${videoSizeCalculatorTool.path}"`);
  expect(render(ImageConverterRoute)).toContain(`href="${videoSizeCalculatorTool.path}"`);
});
