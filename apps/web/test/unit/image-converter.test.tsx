import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { footerColumns } from "#/components/site/links";
import {
  backgroundFor,
  fitsCanvas,
  formatBytes,
  isSvgFile,
  judgeEncode,
  outputName,
  svgIntrinsicSize,
  svgRasterSize,
} from "#/lib/image-converter";
import { imageConverterFaq, imageConverterTool, imageConverterToolHead } from "#/lib/landing-pages";
import { llmsTxt } from "#/lib/llms";
import { sitemapEntries } from "#/lib/sitemap";
import { SITE_ORIGIN } from "#/lib/site";
import { Route as SvgRoute } from "../../src/routes/_site/guides/svg-to-png-mac";
import { Route as WebpRoute } from "../../src/routes/_site/guides/webp-to-png-jpg";
import { Route } from "../../src/routes/_site/tools/image-converter";

const url = `${SITE_ORIGIN}/tools/image-converter`;

function render(route: typeof Route | typeof SvgRoute | typeof WebpRoute): string {
  const Page = route.options.component;
  if (!Page) throw new Error("route has no component");
  return renderToStaticMarkup(<Page />);
}

test("output names swap the extension and keep dots inside the name", () => {
  expect(outputName({ name: "holiday.photo.webp", target: "png" })).toBe("holiday.photo.png");
  expect(outputName({ name: "scan", target: "jpg" })).toBe("scan.jpg");
  expect(outputName({ name: ".webp", target: "webp" })).toBe(".webp.webp");
});

test("sizes read like a file manager's", () => {
  expect(formatBytes(900)).toBe("900 B");
  expect(formatBytes(1536)).toBe("1.5 KB");
  expect(formatBytes(2_400_000)).toBe("2.3 MB");
});

test("SVGs are drawn at their declared size, doubled when small, capped at 4096px", () => {
  expect(isSvgFile({ type: "", name: "logo.SVG" })).toBe(true);
  expect(isSvgFile({ type: "image/png", name: "logo.png" })).toBe(false);
  expect(svgIntrinsicSize('<svg width="24" height="12">')).toEqual({ width: 24, height: 12 });
  expect(svgIntrinsicSize('<svg viewBox="0 0 300 150">')).toEqual({ width: 300, height: 150 });
  expect(svgIntrinsicSize('<svg width="1in" viewBox="0 0 2 1">')).toEqual({
    width: 96,
    height: 48,
  });
  expect(svgIntrinsicSize("<svg>")).toBeNull();
  expect(
    svgIntrinsicSize(
      '<!-- Exported <svg> artwork --><svg width="10" height="20" viewBox="0 0 10 20">',
    ),
  ).toEqual({ width: 10, height: 20 });
  expect(svgRasterSize({ width: 24, height: 12 })).toEqual({ width: 48, height: 24 });
  expect(svgRasterSize({ width: 8000, height: 4000 })).toEqual({ width: 4096, height: 2048 });
  expect(svgRasterSize(null)).toEqual({ width: 1024, height: 1024 });
});

test("canvas limits reject empty and oversized images", () => {
  expect(fitsCanvas({ width: 4000, height: 3000 })).toBe(true);
  expect(fitsCanvas({ width: 0, height: 10 })).toBe(false);
  expect(fitsCanvas({ width: 20000, height: 10 })).toBe(false);
});

test("the tool page's head has its canonical URL and WebPage, web app, FAQ and breadcrumb JSON-LD", () => {
  const head = imageConverterToolHead();
  expect(head.links).toContainEqual({ rel: "canonical", href: url });
  const script = head.scripts.find((s) => s.type === "application/ld+json");
  if (!script) throw new Error("no JSON-LD");
  const data: unknown = JSON.parse(script.children);
  expect(data).toMatchObject({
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
        mainEntity: imageConverterFaq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      }),
    ]),
  });
});

test("the tool page renders the converter, every FAQ answer and tagged download links", () => {
  const html = render(Route);
  expect(html).toContain("Drop an image here, or click to choose one");
  expect(html).toContain('type="file"');
  const text = html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  for (const item of imageConverterFaq) {
    expect(text).toContain(item.q);
    expect(text).toContain(item.a);
  }
  const downloads = [...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]);
  expect(downloads.length).toBeGreaterThan(0);
  for (const href of downloads) {
    expect(href).toBe(
      "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=image-converter",
    );
  }
  expect(html).toContain("convt Photos --to webp -r -o webp");
});

test("the tool page is in the sitemap, llms.txt, the footer and the WebP and SVG guides", () => {
  const entry = sitemapEntries.find((e) => e.path === imageConverterTool.path);
  expect(entry?.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(llmsTxt).toContain(`(${url})`);
  const hrefs = footerColumns.flatMap((column) => column.links.map((link) => link.href));
  expect(hrefs).toContain(imageConverterTool.path);
  expect(render(WebpRoute)).toContain(`href="${imageConverterTool.path}"`);
  expect(render(SvgRoute)).toContain(`href="${imageConverterTool.path}"`);
});

test("SVG sizes read exponent lengths and namespaced roots like plain ones", () => {
  expect(svgIntrinsicSize('<svg width="3e2" height="+1e2">')).toEqual({ width: 300, height: 100 });
  expect(svgIntrinsicSize('<svg width="1e309" height="10" viewBox="0 0 20 10">')).toEqual({
    width: 20,
    height: 10,
  });
  expect(svgIntrinsicSize('<é:svg width="40" height="20">')).toEqual({ width: 40, height: 20 });
  expect(svgRasterSize(svgIntrinsicSize('<svg width="7" viewBox="0 0 28 61">'))).toEqual({
    width: 14,
    height: 31,
  });
  expect(svgRasterSize(svgIntrinsicSize('<svg width="716.8" viewBox="0 0 63 90">'))).toEqual({
    width: 717,
    height: 1024,
  });
  expect(svgRasterSize(svgIntrinsicSize('<svg width="1.14" viewBox="0 0 6 25">'))).toEqual({
    width: 2,
    height: 10,
  });
  expect(svgIntrinsicSize('<svg width="+1e308" viewBox="0 0 10 10">')).toEqual({
    width: 1e308,
    height: 1e308,
  });
  expect(svgIntrinsicSize('<svg width="1e308" viewBox="0 0 1 10">')).toEqual({
    width: 1,
    height: 10,
  });
  expect(svgRasterSize(svgIntrinsicSize('<svg width="1e308" viewBox="0 0 1 10">'))).toEqual({
    width: 2,
    height: 20,
  });
  expect(
    svgIntrinsicSize('<ns0:svg xmlns:ns0="http://www.w3.org/2000/svg" width="300" height="100">'),
  ).toEqual({ width: 300, height: 100 });
  expect(svgIntrinsicSize('<svg width="2em" viewBox="0 0 30 10">')).toEqual({
    width: 30,
    height: 10,
  });
});

test("encodes are judged: null is a failed encode, a PNG for WebP is unsupported", () => {
  expect(judgeEncode({ blob: null, target: "webp" }).kind).toBe("encode-failed");
  expect(judgeEncode({ blob: { type: "image/png" }, target: "webp" }).kind).toBe("unsupported");
  expect(judgeEncode({ blob: { type: "image/jpeg" }, target: "jpg" }).kind).toBe("ok");
  expect(backgroundFor("jpg")).toBe("#ffffff");
  expect(backgroundFor("png")).toBeNull();
  expect(backgroundFor("webp")).toBeNull();
});
