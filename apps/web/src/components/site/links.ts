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
import { GITHUB_URL, routes } from "#/lib/site";

/** Footer columns, shared by the landing page and the other public pages. */
export const footerColumns = [
  {
    title: "Product",
    links: [
      { label: "Download", href: routes.download },
      { label: "Formats", href: routes.formats },
      { label: macFileConverter.footerLabel, href: macFileConverter.path },
      { label: handbrakeAlternative.footerLabel, href: handbrakeAlternative.path },
      { label: cloudconvertAlternative.footerLabel, href: cloudconvertAlternative.path },
      { label: permuteAlternative.footerLabel, href: permuteAlternative.path },
      { label: imageConverterTool.footerLabel, href: imageConverterTool.path },
      { label: videoSizeCalculatorTool.footerLabel, href: videoSizeCalculatorTool.path },
      { label: "Pricing", href: routes.pricing },
      { label: "Changelog", href: routes.changelog },
    ],
  },
  {
    // Every guide, so each one is a link away from the homepage and every other page.
    title: "Guides",
    links: [
      ...guides.map((guide) => ({ label: guide.footerLabel, href: guidePath(guide.slug) })),
      { label: "All guides", href: routes.guides },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "File conversion API", href: routes.api },
      { label: commandLineConverter.footerLabel, href: commandLineConverter.path },
      { label: "API docs", href: routes.apiDocs },
      { label: "GitHub", href: GITHUB_URL },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Privacy", href: routes.privacy },
      { label: "Terms", href: routes.terms },
      { label: "Contact", href: routes.contact },
      { label: "Brand", href: routes.brand },
    ],
  },
];

/** Header links on every public page that uses the shared site nav. */
export const headerLinks = [
  { label: "Download", href: routes.download },
  { label: "Formats", href: routes.formats },
  { label: "Pricing", href: routes.pricing },
  { label: "API", href: routes.api },
];
