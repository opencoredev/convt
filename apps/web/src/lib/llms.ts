import formats from "../../content/formats.json";

import { guidePath, guides } from "#/lib/guides";
import {
  cloudconvertAlternative,
  commandLineConverter,
  handbrakeAlternative,
  imageConverterTool,
  macFileConverter,
  permuteAlternative,
  videoSizeCalculatorTool,
} from "#/lib/landing-pages";
import { GITHUB_URL, RAYCAST_URL, SITE_ORIGIN, prices, routes } from "#/lib/site";

// /llms.txt (llmstxt.org): a plain summary of convt and its public pages for AI agents and
// answer engines. Keep every line true for the current release; the docs Worker publishes
// its own /docs/llms.txt for the API.

const page = (title: string, path: string, about: string) =>
  `- [${title}](${SITE_ORIGIN}${path}): ${about}`;

export const llmsTxt = `# convt

> convt converts images, video, audio and documents on your own computer. Right-click a file, pick a format, and the result is written next to the original, without uploading the file.

- Desktop app for macOS (Apple silicon), Windows (x86_64) and Linux (x86_64: AppImage, .deb, .rpm and tarball).
- A "Convert with convt" menu in Finder on macOS and in Linux file managers. The Windows Explorer menu is not in the installer yet.
- The \`convt\` command-line tool ships in the same install: \`convt clip.mov --to mp4\`, \`convt photos/ --to webp -r\`, \`convt lease.pdf --to png --pages 1-3\`.
- ${formats.formats.length} formats, converted with FFmpeg, PDFium, LibreOffice, libheif and native image libraries. Word, Excel and PowerPoint need LibreOffice: a one-time document pack download on Windows, or a LibreOffice install on macOS and Linux.
- Install on macOS with Homebrew: \`brew tap opencoredev/convt https://github.com/opencoredev/convt\` then \`brew install --cask opencoredev/convt/convt\`.
- convt is paid, once. There is no free tier. Neither license is a subscription. The source code is AGPL-3.0.
- Desktop: $${prices.desktop}, paid once. The app and the \`convt\` command on macOS, Windows and Linux (the right-click menu on macOS and Linux), with every future desktop update.
- Desktop + Cloud: $${prices.desktopCloud}, paid once. A Desktop license plus one year of cloud conversions (50 GB of input a month). It does not renew; buy it again for another year.
- Cloud API: $${prices.apiPerConversion} per successful conversion.
- Trials: the \`convt\` command works fully for 7 days from your first conversion. The desktop app can start a 7-day trial of convt Pro from your account; that trial needs a card and becomes a paid Pro subscription unless you cancel before it ends (see the terms). Pro is not sold on the pricing page.
- Cloud conversions are separate and paid: the cloud API, conversions from a phone or browser with Desktop + Cloud, and the app's Cloud option all upload the file to convt's servers. In the current app (0.5.0), the Cloud option needs an existing convt Pro subscription. The \`convt\` command never uploads a file, and the app uploads one only when you pick Cloud for a job.

## Pages

${[
  page("Home", "/", "what convt does, how the right-click menu works, and pricing."),
  page("Supported formats", routes.formats, "every format convt reads and what each converts to."),
  page(
    "Download",
    routes.download,
    "installers for macOS, Windows and Linux (asks you to sign in first).",
  ),
  page(macFileConverter.heading, macFileConverter.path, macFileConverter.summary),
  page(commandLineConverter.heading, commandLineConverter.path, commandLineConverter.summary),
  page(handbrakeAlternative.heading, handbrakeAlternative.path, handbrakeAlternative.summary),
  page(
    cloudconvertAlternative.heading,
    cloudconvertAlternative.path,
    cloudconvertAlternative.summary,
  ),
  page(permuteAlternative.heading, permuteAlternative.path, permuteAlternative.summary),
  page(imageConverterTool.heading, imageConverterTool.path, imageConverterTool.summary),
  page(
    videoSizeCalculatorTool.heading,
    videoSizeCalculatorTool.path,
    videoSizeCalculatorTool.summary,
  ),
  page("Guides", routes.guides, "step-by-step conversion guides, built-in methods first."),
  page("Changelog", routes.changelog, "what changed in each release."),
  page("Contact and help", routes.contact, "support email, license keys, billing and bug reports."),
  page("Brand kit", routes.brand, "logo, wordmark, colors and type."),
].join("\n")}

## Guides

${guides.map((guide) => page(guide.heading, guidePath(guide.slug), guide.summary)).join("\n")}

## API docs

- [convt file conversion API](${SITE_ORIGIN}/api): convert images, video, audio, documents and PDFs with one HTTP request, $${prices.apiPerConversion} per successful conversion.
- [convt API docs](${SITE_ORIGIN}/docs): quick start, guides and the API reference.
- [API docs for agents](${SITE_ORIGIN}/docs/llms.txt): the docs' own llms.txt.

## Optional

- [Source code on GitHub](${GITHUB_URL})
- [Raycast extension](${RAYCAST_URL})
- [Privacy policy](${SITE_ORIGIN}${routes.privacy})
- [Terms of service](${SITE_ORIGIN}${routes.terms})
`;
