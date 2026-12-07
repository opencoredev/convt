import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { footerColumns } from "#/components/site/links";
import {
  permuteAlternative,
  permuteAlternativeFaq,
  permuteAlternativeHead,
} from "#/lib/landing-pages";
import { llmsTxt } from "#/lib/llms";
import { sitemapEntries } from "#/lib/sitemap";
import { SITE_ORIGIN } from "#/lib/site";
import { Route as HandbrakeRoute } from "../../src/routes/_site/handbrake-alternative";
import { Route as MacRoute } from "../../src/routes/_site/mac-file-converter";
import { Route } from "../../src/routes/_site/permute-alternative";

const url = `${SITE_ORIGIN}/permute-alternative`;

function render(route: typeof Route | typeof HandbrakeRoute | typeof MacRoute): string {
  const Page = route.options.component;
  if (!Page) throw new Error("route has no component");
  return renderToStaticMarkup(<Page />);
}

type GraphNode = {
  "@type": string;
  url?: string;
  itemListElement?: { name: string }[];
  mainEntity?: { name: string; acceptedAnswer: { text: string } }[];
};

test("the Permute page's head has its canonical URL and WebPage, tool list, FAQ and breadcrumb JSON-LD", () => {
  const head = permuteAlternativeHead();
  expect(head.links).toContainEqual({ rel: "canonical", href: url });
  const script = head.scripts.find((s) => s.type === "application/ld+json");
  if (!script) throw new Error("no JSON-LD");
  const graph = (JSON.parse(script.children) as { "@graph": GraphNode[] })["@graph"];
  const types = graph.map((node) => node["@type"]);
  for (const type of ["WebPage", "ItemList", "FAQPage", "BreadcrumbList", "Organization"]) {
    expect(types).toContain(type);
  }
  const list = graph.find((node) => node["@type"] === "ItemList")?.itemListElement ?? [];
  expect(list.map((item) => item.name)).toEqual([
    "convt",
    "Shutter Encoder",
    "Adapter",
    "HandBrake",
    "FFmpeg",
  ]);
  const faq = graph.find((node) => node["@type"] === "FAQPage")?.mainEntity ?? [];
  expect(faq.map((item) => item.name)).toEqual(permuteAlternativeFaq.map((item) => item.q));
  expect(graph.find((node) => node["@type"] === "WebPage")?.url).toBe(url);
});

test("the Permute page tags downloads, gives every tool the same block and shows the FAQ text", () => {
  const html = render(Route);
  const downloads = [...html.matchAll(/href="(\/download[^"]*)"/g)].map((m) => m[1]);
  expect(downloads.length).toBeGreaterThan(0);
  for (const href of downloads) {
    expect(href).toBe(
      "/download?utm_source=convt_guides&amp;utm_medium=organic&amp;utm_campaign=permute-alternative",
    );
  }
  for (const tool of ["convt", "Shutter Encoder", "Adapter", "HandBrake", "FFmpeg"]) {
    expect(html).toContain(`${tool} is best for`);
    expect(html).toContain(`Where ${tool} falls short`);
  }
  expect(html).toContain("Where Permute is better");
  expect(html).toContain("convt videos --to mp4 -r -o mp4");
  expect(html).toContain("2 converted, 0 failed");
  // FAQPage JSON-LD must match text shown on the page.
  for (const item of permuteAlternativeFaq) {
    expect(html).toContain(renderToStaticMarkup(<>{item.a}</>));
  }
});

test("the Permute page is in the sitemap, llms.txt, the footer, the HandBrake page and the Mac page", () => {
  const entry = sitemapEntries.find((e) => e.path === permuteAlternative.path);
  expect(entry?.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(llmsTxt).toContain(`(${url})`);
  const hrefs = footerColumns.flatMap((column) => column.links.map((link) => link.href));
  expect(hrefs).toContain(permuteAlternative.path);
  expect(render(HandbrakeRoute)).toContain(`href="${permuteAlternative.path}"`);
  expect(render(MacRoute)).toContain(`href="${permuteAlternative.path}"`);
});
