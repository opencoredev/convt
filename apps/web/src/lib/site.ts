// Public-site facts and outbound links in one place. Values marked PLACEHOLDER
// are stand-ins that Leo replaces before launch; the report lists each one.

/** Canonical origin for sitemap, canonical links and Open Graph URLs. */
export const SITE_ORIGIN = "https://convt.app";
export const SITE_NAME = "convt";

export const GITHUB_URL = "https://github.com/opencoredev/convt";
/** The Raycast extension by Dhruv Suthar (0xdhrv); source in integrations/raycast. */
export const RAYCAST_URL = "https://www.raycast.com/0xdhrv/convt";

/**
 * True since launch (7 October 2026): the landing page links downloads, sign-in, the
 * Desktop and Pro checkouts and the footer pages. Setting it to false swaps those
 * links for placeholder labels and hides the footer links. SALES still keeps the API off.
 */
export const LAUNCHED = true;

/** The convt post on Product Hunt, linked from the landing page badge. */
export const PRODUCT_HUNT_URL =
  "https://www.producthunt.com/products/convt?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-convt-2";

/**
 * The landing page is prerendered static HTML, so the browser decides when the Product
 * Hunt badge appears: from 3 am Eastern (EDT) on 7 October 2026.
 */
export const PRODUCT_HUNT_FROM = Date.parse("2026-10-07T03:00:00-04:00");

/** PLACEHOLDER: support inbox (plan P12). */
export const SUPPORT_EMAIL = "support@convt.app";
/** PLACEHOLDER: privacy and data-request inbox. */
export const PRIVACY_EMAIL = "privacy@convt.app";

/**
 * Facts the privacy policy and terms state about who sells convt. convt is the trading
 * name; Polar sells every purchase as merchant of record. No postal address is published.
 */
export const legal = {
  /** The name the pages give the seller and data controller. */
  entity: "convt",
  /** Days after a Desktop or Pro payment in which a refund needs no reason. */
  refundDays: 14,
  /** Completes "These terms are governed by …". */
  governingLaw: "the laws of the State of Florida, USA",
  /** Completes "Any dispute about them goes to …". */
  courts: "the state and federal courts located in Florida",
  /** The day this text takes effect; move it to the merge date if that slips. */
  effectiveDate: "October 7, 2026",
} as const;

/** Internal routes the landing page and the site footer link to. */
export const routes = {
  download: "/download",
  formats: "/formats",
  guides: "/guides",
  macFileConverter: "/mac-file-converter",
  commandLineConverter: "/command-line-file-converter",
  handbrakeAlternative: "/handbrake-alternative",
  cloudconvertAlternative: "/cloudconvert-alternative",
  permuteAlternative: "/permute-alternative",
  /** The free in-browser image converter. */
  imageConverter: "/tools/image-converter",
  /** The free in-browser video file size and bitrate calculator. */
  videoSizeCalculator: "/tools/video-file-size-calculator",
  pricing: "/#pricing",
  changelog: "/changelog",
  apiDocs: "/docs/api",
  /** The cloud API's landing page. */
  api: "/api",
  privacy: "/privacy",
  terms: "/terms",
  contact: "/contact",
  brand: "/brand",
  signIn: "/sign-in",
  dashboard: "/dashboard",
} as const;

/** Checkout for the $39 Desktop License; works signed out. */
export const BUY_DESKTOP_URL = "/checkout/desktop";
/** Checkout for Desktop + Cloud ($69 once); signs in first, since the cloud year is the account's. */
export const BUY_BUNDLE_URL = "/checkout/bundle";

/**
 * Prices in US dollars as the landing page's pricing section shows them
 * (components/landing/pricing.tsx). JSON-LD and /llms.txt read these, so they never disagree.
 */
export const prices = { desktop: 39, desktopCloud: 69, apiPerConversion: 0.01 } as const;

/** The two one-time products as schema.org offers, for the homepage, which shows both prices. */
export const softwareOffers = [
  { name: "Desktop", price: prices.desktop },
  { name: "Desktop + Cloud", price: prices.desktopCloud },
].map(({ name, price }) => ({
  "@type": "Offer",
  name,
  price: String(price),
  priceCurrency: "USD",
  url: `${SITE_ORIGIN}${routes.pricing}`,
}));

/** A calendar day, `YYYY-MM-DD`, as the sitemap's `lastmod` expects. */
type IsoDate = `${number}-${number}-${number}`;

/**
 * Pages listed in the sitemap, in order; the sitemap route adds /guides and each guide after
 * these, dated from `guides`. /download asks for an account, so it isn't one, and the docs
 * (/docs, /docs/api) have their own sitemap on the convt-docs Worker.
 *
 * `lastmod` is the day the page's content last changed, taken from git (the route file, the
 * content or components it renders, and the shared site header and footer), never the build
 * time. Move it when you change what the page says, not for refactors that leave the page
 * the same. `listsGuides` marks a page that renders links to every guide: `"headings"` (only
 * headings and links, like /formats) advances when a guide is added; `"cards"` (headings and
 * descriptions) also advances when a guide's listing copy changes.
 */
export const sitemapPages = [
  { path: "/", lastmod: "2026-11-30" },
  { path: routes.formats, lastmod: "2026-10-30", listsGuides: "headings" },
  { path: routes.changelog, lastmod: "2026-10-26" },
  { path: routes.contact, lastmod: "2026-10-30" },
  { path: routes.brand, lastmod: "2026-10-23" },
  { path: routes.macFileConverter, lastmod: "2026-12-07", listsGuides: "cards" },
  { path: routes.commandLineConverter, lastmod: "2026-11-27", listsGuides: "cards" },
  { path: routes.handbrakeAlternative, lastmod: "2026-12-08" },
  { path: routes.cloudconvertAlternative, lastmod: "2026-12-04" },
  { path: routes.permuteAlternative, lastmod: "2026-12-07" },
  { path: routes.imageConverter, lastmod: "2026-12-08" },
  { path: routes.videoSizeCalculator, lastmod: "2026-12-08" },
  { path: routes.api, lastmod: "2026-11-23" },
  { path: routes.privacy, lastmod: "2026-10-27" },
  { path: routes.terms, lastmod: "2026-10-30" },
] as const satisfies readonly {
  path: string;
  lastmod: IsoDate;
  listsGuides?: "headings" | "cards";
}[];

/**
 * The day /guides itself last changed beyond its guide cards (its intro and the Comparisons
 * list). The sitemap dates /guides from the later of this and the newest guide listing.
 */
export const guidesIndexLastmod: IsoDate = "2026-12-08";

/** The docs Worker's own sitemap, referenced from robots.txt. */
export const DOCS_SITEMAP_URL = `${SITE_ORIGIN}/docs/sitemap.xml`;

/** Share card for every public page: the landing hero at 1200x630 (public/og.png). */
const OG_IMAGE = {
  url: `${SITE_ORIGIN}/og.png`,
  width: 1200,
  height: 630,
  alt: "convt: convert any file with a right-click.",
};

/** Head tags for a public page: title, description, canonical URL and Open Graph. */
export function seo({
  title,
  description,
  path,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
}) {
  const url = `${SITE_ORIGIN}${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: type },
      { property: "og:url", content: url },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:image", content: OG_IMAGE.url },
      { property: "og:image:width", content: String(OG_IMAGE.width) },
      { property: "og:image:height", content: String(OG_IMAGE.height) },
      { property: "og:image:alt", content: OG_IMAGE.alt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: OG_IMAGE.url },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/** BreadcrumbList JSON-LD for a public page one level below the homepage, like /formats. */
export function topLevelBreadcrumb({ name, path }: { name: string; path: string }) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name, item: `${SITE_ORIGIN}${path}` },
    ],
  };
}

/** The head `scripts` entry carrying `topLevelBreadcrumb` as JSON-LD, for pages with no other structured data. */
export function topLevelBreadcrumbScript({ name, path }: { name: string; path: string }) {
  return {
    type: "application/ld+json",
    children: JSON.stringify({
      "@context": "https://schema.org",
      ...topLevelBreadcrumb({ name, path }),
    }),
  };
}
