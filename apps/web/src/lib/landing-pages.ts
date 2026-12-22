// Landing pages: top-level marketing pages for one audience or search, such as
// /mac-file-converter. Each has a route file under routes/_site; this list feeds their head
// tags, /llms.txt and the footer. Their sitemap dates live in `sitemapPages` in site.ts.

import { SITE_NAME, SITE_ORIGIN, prices, routes, seo } from "./site";

export type LandingPage = {
  path: string;
  /** The <title>, shared cards and search result title. */
  title: string;
  /** The page's h1. */
  heading: string;
  /** A short link label for the site footer. */
  footerLabel: string;
  description: string;
  /** One plain line on what the page covers, for /llms.txt. */
  summary: string;
  /** `utm_campaign` on the page's download links. */
  campaign: string;
  /** `operatingSystem` in the page's SoftwareApplication JSON-LD: only systems with a release. */
  operatingSystem: string;
};

export const macFileConverter = {
  path: routes.macFileConverter,
  title: "File converter for Mac: video, audio, images, PDFs · convt",
  heading: "A file converter for your Mac",
  footerLabel: "Mac file converter",
  description:
    "A file converter for Mac: video, audio, images, PDFs and Office files from Finder's right-click menu, and whole folders at once in Terminal. Built-in Mac tools first.",
  summary:
    "What Finder, Preview, QuickTime and Music convert on a Mac, then what convt adds: the Finder menu, every format, folders in Terminal, limits and price.",
  campaign: "mac-file-converter",
  operatingSystem: "macOS 13 or later (Apple silicon)",
} as const satisfies LandingPage;

/** A question and its plain-text answer, shown on a page and repeated as FAQPage JSON-LD. */
export type FaqItem = { q: string; a: string };

/** The questions /mac-file-converter answers, shown on the page and as FAQPage JSON-LD. */
export const macFileConverterFaq = [
  {
    q: "Is convt free?",
    a: `No. The source code is open (AGPL-3.0), but the signed Mac app is $${prices.desktop} once. The built-in tools at the top of this page cost nothing, and for one photo or one video they're often enough.`,
  },
  {
    q: "Is there a trial, and is convt a subscription?",
    a: `Neither license is a subscription: Desktop is $${prices.desktop} once and Desktop + Cloud is $${prices.desktopCloud} once. The convt command works fully for 7 days from your first conversion. The app can instead start a 7-day trial of convt Pro from your account; that trial needs a card and becomes a paid Pro subscription unless you cancel before it ends.`,
  },
  {
    q: "Does it upload my files?",
    a: "Not for local conversions, which is everything on this page. The only uploads are cloud jobs, which you pick per job. In the current app (0.5.0), cloud jobs need an existing convt Pro subscription; Desktop + Cloud covers cloud conversions from a phone or browser.",
  },
  {
    q: "How is it different from Permute or HandBrake?",
    a: "HandBrake is a free video encoder with many settings. It makes video files only, not images, audio files or documents. Permute is a paid Mac app that converts video, audio, images and PDFs. convt also converts Office documents, has a command-line tool for folders and scripts, and runs on Windows and Linux too.",
  },
  {
    q: "Which file converter apps work on both Mac and Windows?",
    a: "convt runs on Mac, Windows and Linux, and one license covers all three. HandBrake (video only) and FFmpeg (command line only) also run on both. Permute is Mac only and File Converter is Windows only. On Windows, convt's Explorer right-click menu isn't in the installer yet, so you convert from the app or the convt command.",
  },
] as const satisfies readonly FaqItem[];

export const commandLineConverter = {
  path: routes.commandLineConverter,
  title: "Command-line file converter for media and documents · convt",
  heading: "One command-line tool for every kind of file",
  footerLabel: "Command-line converter",
  description:
    "One command converts images, video, audio, PDFs and Office files: whole folders, presets and JSON progress, run locally on Mac, Windows or Linux.",
  summary:
    "The convt command: one pattern for images, video, audio, PDFs and documents, folders, options, presets, JSON progress for scripts, the SKILL.md for AI agents, and how it compares with FFmpeg, ImageMagick, LibreOffice and Pandoc.",
  campaign: "command-line-file-converter",
  operatingSystem: "macOS (Apple silicon), Windows (x86_64), Linux (x86_64)",
} as const satisfies LandingPage;

export const handbrakeAlternative = {
  path: routes.handbrakeAlternative,
  title: "HandBrake alternatives for everyday conversions (2026) · convt",
  heading: "HandBrake alternatives for everyday conversions",
  footerLabel: "HandBrake alternatives",
  description:
    "HandBrake can't make MP3s, photos or PDFs. convt, Shutter Encoder, Permute, VidCoder and FFmpeg compared on price, platforms and what they convert.",
  summary:
    "When to keep HandBrake and when to switch, a comparison of convt, Shutter Encoder, Permute, VidCoder and FFmpeg (price, platforms, what each converts), where HandBrake is better, and the same jobs in convt.",
  campaign: "handbrake-alternative",
  operatingSystem: "macOS (Apple silicon), Windows (x86_64), Linux (x86_64)",
} as const satisfies LandingPage;

export const cloudconvertAlternative = {
  path: routes.cloudconvertAlternative,
  title: "CloudConvert alternatives, including offline ones (2026) · convt",
  heading: "CloudConvert alternatives, including offline ones",
  footerLabel: "CloudConvert alternatives",
  description:
    "CloudConvert converts on its servers and allows 10 free conversion credits a day. convt, VERT, File Converter, Convertio and FreeConvert compared on price and privacy.",
  summary:
    "When to keep CloudConvert and when to switch, the offline options, a comparison of convt, VERT, File Converter, Convertio and FreeConvert (price, platforms, where your files go), where CloudConvert is better, and convt's per-file cloud API.",
  campaign: "cloudconvert-alternative",
  operatingSystem: "macOS (Apple silicon), Windows (x86_64), Linux (x86_64)",
} as const satisfies LandingPage;

export const permuteAlternative = {
  path: routes.permuteAlternative,
  title: "Permute alternatives for Mac video and audio (2026) · convt",
  heading: "Permute alternatives for converting video and audio",
  footerLabel: "Permute alternatives",
  description:
    "Permute is $14.99 and Mac only, and version 4 needs macOS 26. convt, Shutter Encoder, Adapter, HandBrake and FFmpeg compared on price, platforms and formats.",
  summary:
    "When to keep Permute and when to look elsewhere (Windows or Linux, older macOS, Office files, folders and scripts), a comparison of convt, Shutter Encoder, Adapter, HandBrake and FFmpeg (price, platforms, what each converts), where Permute is better, and the same jobs in convt.",
  campaign: "permute-alternative",
  operatingSystem: "macOS (Apple silicon), Windows (x86_64), Linux (x86_64)",
} as const satisfies LandingPage;

/** Comparison pages, in the order /guides lists them. */
export const comparisonPages = [
  handbrakeAlternative,
  cloudconvertAlternative,
  permuteAlternative,
] as const;

/** The download page with a landing page's campaign tags. */
const landingDownloadUrl = (page: LandingPage) =>
  `${routes.download}?utm_source=convt_guides&utm_medium=organic&utm_campaign=${page.campaign}`;

export const macFileConverterDownloadUrl = landingDownloadUrl(macFileConverter);
export const commandLineConverterDownloadUrl = landingDownloadUrl(commandLineConverter);
export const handbrakeAlternativeDownloadUrl = landingDownloadUrl(handbrakeAlternative);
export const cloudconvertAlternativeDownloadUrl = landingDownloadUrl(cloudconvertAlternative);
export const permuteAlternativeDownloadUrl = landingDownloadUrl(permuteAlternative);

/** Head tags for a landing page: SEO and Open Graph, plus WebPage, app and breadcrumb JSON-LD. */
function landingPageHead(page: LandingPage, faq: readonly FaqItem[] = []) {
  const url = `${SITE_ORIGIN}${page.path}`;
  const tags = seo({ title: page.title, description: page.description, path: page.path });
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "en",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        about: { "@id": `${url}#software` },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${url}#software`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: page.operatingSystem,
        offers: { "@type": "Offer", price: String(prices.desktop), priceCurrency: "USD" },
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
      ...(faq.length > 0
        ? [
            {
              "@type": "FAQPage",
              "@id": `${url}#faq`,
              mainEntity: faq.map((item) => ({
                "@type": "Question",
                name: item.q,
                acceptedAnswer: { "@type": "Answer", text: item.a },
              })),
            },
          ]
        : []),
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: page.heading, item: url },
        ],
      },
      {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        logo: `${SITE_ORIGIN}/apple-touch-icon.png`,
      },
    ],
  };
  return {
    ...tags,
    scripts: [{ type: "application/ld+json", children: JSON.stringify(structuredData) }],
  };
}

/** Head tags for /mac-file-converter. */
export const macFileConverterHead = () => landingPageHead(macFileConverter, macFileConverterFaq);

/** Head tags for /command-line-file-converter. */
export const commandLineConverterHead = () => landingPageHead(commandLineConverter);

/** Head tags for /handbrake-alternative. */
export const handbrakeAlternativeHead = () => landingPageHead(handbrakeAlternative);

/**
 * Head tags for a comparison page: SEO and Open Graph, plus WebPage, breadcrumb and an ItemList
 * of the tools the page compares, in page order, instead of the single-app graph above.
 */
function comparisonPageHead(
  page: LandingPage,
  items: readonly { name: string; url: string }[],
  faq: readonly FaqItem[] = [],
) {
  const url = `${SITE_ORIGIN}${page.path}`;
  const tags = seo({ title: page.title, description: page.description, path: page.path });
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "en",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        mainEntity: { "@id": `${url}#tools` },
      },
      {
        "@type": "ItemList",
        "@id": `${url}#tools`,
        name: page.heading,
        itemListElement: items.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: item.name,
          url: item.url,
        })),
      },
      ...(faq.length > 0
        ? [
            {
              "@type": "FAQPage",
              "@id": `${url}#faq`,
              mainEntity: faq.map((item) => ({
                "@type": "Question",
                name: item.q,
                acceptedAnswer: { "@type": "Answer", text: item.a },
              })),
            },
          ]
        : []),
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: page.heading, item: url },
        ],
      },
      {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        logo: `${SITE_ORIGIN}/apple-touch-icon.png`,
      },
    ],
  };
  return {
    ...tags,
    scripts: [{ type: "application/ld+json", children: JSON.stringify(structuredData) }],
  };
}

/** The tools /cloudconvert-alternative compares, in the order of its blocks. */
export const cloudconvertAlternativeTools = [
  { name: "convt", url: `${SITE_ORIGIN}/` },
  { name: "VERT", url: "https://vert.sh/" },
  { name: "File Converter", url: "https://file-converter.io/" },
  { name: "Convertio", url: "https://convertio.co/" },
  { name: "FreeConvert", url: "https://www.freeconvert.com/" },
] as const;

/** Head tags for /cloudconvert-alternative. */
export const cloudconvertAlternativeHead = () =>
  comparisonPageHead(cloudconvertAlternative, cloudconvertAlternativeTools);

/** The tools /permute-alternative compares, in the order of its blocks. */
export const permuteAlternativeTools = [
  { name: "convt", url: `${SITE_ORIGIN}/` },
  { name: "Shutter Encoder", url: "https://www.shutterencoder.com/" },
  { name: "Adapter", url: "https://macroplant.com/adapter" },
  { name: "HandBrake", url: "https://handbrake.fr/" },
  { name: "FFmpeg", url: "https://ffmpeg.org/" },
] as const;

/** The questions /permute-alternative answers, shown on the page and as FAQPage JSON-LD. */
export const permuteAlternativeFaq = [
  {
    q: "Is there a free alternative to Permute?",
    a: "Yes. Shutter Encoder (Mac, Windows and Linux) is the closest free match for video and audio, Adapter (Mac and Windows) is the simplest, HandBrake is free for video only, and FFmpeg is free on the command line. convt isn't free: the source is open (AGPL-3.0), but the signed app is $39 once. The convt command works fully for 7 days from your first conversion.",
  },
  {
    q: "Does Permute work on Windows?",
    a: "No. Permute is Mac only. convt, Shutter Encoder, HandBrake and FFmpeg run on Mac, Windows and Linux, and Adapter on Mac and Windows. On Windows, convt's Explorer right-click menu isn't in the installer yet, so you convert from the app or the convt command.",
  },
  {
    q: "Does Permute 4 run on macOS 15?",
    a: "No. Permute 4 needs macOS 26 on Apple silicon. Buying it from the developer's site also gets you a Permute 3 code for macOS 11 to 15; the App Store sells Permute 4 on its own. convt runs on macOS 13 or later on Apple silicon.",
  },
  {
    q: "Permute or HandBrake: which is better for converting video on a Mac?",
    a: "HandBrake if you want free, fine control over video encoding, filters and tracks. Permute if you want drag-and-drop simplicity, audio and image conversion too, and editing tools, for $14.99. HandBrake only writes MP4, MKV and WebM video files.",
  },
  {
    q: "Does convt upload my files?",
    a: "Not for local conversions, which is everything on this page. The only uploads are cloud jobs, which you pick per job. In the current app (0.5.0), cloud jobs need an existing convt Pro subscription.",
  },
] as const satisfies readonly FaqItem[];

/** Head tags for /permute-alternative. */
export const permuteAlternativeHead = () =>
  comparisonPageHead(permuteAlternative, permuteAlternativeTools, permuteAlternativeFaq);

/** The free in-browser image converter at /tools/image-converter. */
export const imageConverterTool = {
  path: routes.imageConverter,
  title: "Private image converter, no upload: PNG, JPG, WebP · convt",
  heading: "Convert images privately, in your browser",
  footerLabel: "Free image converter",
  description:
    "Convert PNG, JPG, WebP, AVIF, GIF, BMP or SVG to PNG, JPG or WebP in your browser. The file is never uploaded and there's no sign-in. Free, one image at a time.",
  summary:
    "A browser tool, separate from the paid app, that turns one PNG, JPG, WebP, AVIF, GIF, BMP or SVG image into PNG, JPG or WebP inside the tab with no upload and no sign-in; its limits; and how to convert folders with convt.",
  campaign: "image-converter",
  operatingSystem: "Any (runs in a web browser)",
} as const satisfies LandingPage;

export const imageConverterToolDownloadUrl = landingDownloadUrl(imageConverterTool);

/** The questions /tools/image-converter answers, shown on the page and as FAQPage JSON-LD. */
export const imageConverterFaq = [
  {
    q: "Is this image converter free?",
    a: `Yes. It runs in your browser, with no account and no limit on how many images you convert one by one. convt, the desktop app for folders, HEIC photos and video, costs $${prices.desktop} once.`,
  },
  {
    q: "Are my images uploaded?",
    a: "No. The conversion runs in your browser tab, and the page sends no request with your file. It keeps working if you go offline after the page loads.",
  },
  {
    q: "Which formats can it convert?",
    a: "It opens PNG, JPG, WebP, AVIF, GIF, BMP and SVG images, as long as your browser can display them, and saves PNG, JPG or WebP.",
  },
  {
    q: "Does it keep EXIF data like the date and location?",
    a: "No. The new file has no date, camera or GPS metadata, which also means a location stored in a photo isn't passed on.",
  },
] as const satisfies readonly { q: string; a: string }[];

/** Head tags for /tools/image-converter: SEO and Open Graph, plus WebPage, web app, FAQ and breadcrumb JSON-LD. */
export function imageConverterToolHead() {
  const page = imageConverterTool;
  const url = `${SITE_ORIGIN}${page.path}`;
  const tags = seo({ title: page.title, description: page.description, path: page.path });
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "en",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        mainEntity: { "@id": `${url}#app` },
      },
      {
        "@type": "WebApplication",
        "@id": `${url}#app`,
        name: "convt image converter",
        url,
        applicationCategory: "MultimediaApplication",
        operatingSystem: page.operatingSystem,
        browserRequirements: "Requires JavaScript and HTML5 canvas.",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: imageConverterFaq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: page.heading, item: url },
        ],
      },
      {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        logo: `${SITE_ORIGIN}/apple-touch-icon.png`,
      },
    ],
  };
  return {
    ...tags,
    scripts: [{ type: "application/ld+json", children: JSON.stringify(structuredData) }],
  };
}

export const videoSizeCalculatorTool = {
  path: routes.videoSizeCalculator,
  title: "Video file size calculator: bitrate and size · convt",
  heading: "Video file size calculator",
  footerLabel: "Video size calculator",
  description:
    "Calculate video file size from duration and bitrate, or find the HandBrake bitrate for a 10 MB, 25 MB or 100 MB limit. Runs in your browser, no upload.",
  summary:
    "A browser calculator, separate from the paid app, that estimates video file size from duration and bitrate or solves for the HandBrake bitrate to hit an upload limit, with verified RF presets for Mac compression.",
  campaign: "video-file-size-calculator",
  operatingSystem: "Any (runs in a web browser)",
} as const satisfies LandingPage;

export const videoSizeCalculatorToolDownloadUrl = landingDownloadUrl(videoSizeCalculatorTool);

/** Browser tools listed on /guides, alongside the guides and comparisons. */
export const toolPages = [
  imageConverterTool,
  videoSizeCalculatorTool,
] as const satisfies readonly LandingPage[];

/** The questions /tools/video-file-size-calculator answers, shown on the page and as FAQPage JSON-LD. */
export const videoSizeCalculatorFaq = [
  {
    q: "How big is a 1-minute 1080p video?",
    a: "About 62 MB at a typical 8 Mbps H.264 video bitrate with 128 kbps stereo audio and ~2% MP4 container overhead (60 MB for the video stream alone). The same 1-minute clip in H.265/HEVC at 4.5 Mbps runs about 35 MB.",
  },
  {
    q: "How do I compress a video on a Mac without losing quality?",
    a: "Use HandBrake (free, open-source) with Constant Quality encoding: start at RF 20 to 24 for 1080p or RF 22 to 28 for 4K with x264/x265, or pick the H.265 Apple VideoToolbox 1080p or 4K preset for faster hardware encoding. Switch to average bitrate with multi-pass encoding (matching your audio bitrate on the Audio tab, or removing audio at 0 kbps) and check the exported file size when you must stay under a fixed size limit.",
  },
  {
    q: "Why does my exported MP4 differ slightly from the estimate?",
    a: "Constant Quality (CRF/RF) encoders raise bitrate during fast motion and lower it on static shots, so actual size varies by scene complexity. Fixed-bitrate multi-pass encodes land close to the estimate, and Windows Explorer reports binary MiB (about 4.9% smaller numerically than macOS Finder decimal MB).",
  },
  {
    q: "Can convt compress an MP4 to a smaller MP4?",
    a: `No. convt 0.5.0 converts between video formats (such as MOV, MKV, WebM or AVI to MP4) plus images, audio and documents for $${prices.desktop} once, and it does not re-encode an MP4 into a smaller MP4 or expose bitrate sliders. Use HandBrake or FFmpeg when you need same-format video compression.`,
  },
] as const satisfies readonly FaqItem[];

/** Head tags for /tools/video-file-size-calculator: SEO and Open Graph, plus WebPage, web app, FAQ and breadcrumb JSON-LD. */
export function videoSizeCalculatorToolHead() {
  const page = videoSizeCalculatorTool;
  const url = `${SITE_ORIGIN}${page.path}`;
  const tags = seo({ title: page.title, description: page.description, path: page.path });
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "en",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        mainEntity: { "@id": `${url}#app` },
      },
      {
        "@type": "WebApplication",
        "@id": `${url}#app`,
        name: "convt video file size calculator",
        url,
        applicationCategory: "MultimediaApplication",
        operatingSystem: page.operatingSystem,
        browserRequirements: "Requires JavaScript.",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        publisher: { "@id": `${SITE_ORIGIN}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: videoSizeCalculatorFaq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: page.heading, item: url },
        ],
      },
      {
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}/#organization`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        logo: `${SITE_ORIGIN}/apple-touch-icon.png`,
      },
    ],
  };
  return {
    ...tags,
    scripts: [{ type: "application/ld+json", children: JSON.stringify(structuredData) }],
  };
}
