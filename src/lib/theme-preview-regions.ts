/**
 * Explicit, whitelisted map from site regions to palette tokens.
 *
 * The components that render a real region spread `themeRegion("header")`
 * (or another id) onto the element. The bridge reads those data attributes;
 * nothing is inferred by comparing computed colours, so a token is only offered
 * for editing where the markup says it is actually used.
 */

import { isThemeTokenName } from "./theme-preview-protocol.ts";

export interface ThemePreviewRegion {
  label: string;
  tokens: readonly string[];
}

export const THEME_PREVIEW_REGIONS = {
  page: { label: "Page background", tokens: ["background", "foreground"] },
  pageContent: { label: "Page canvas", tokens: ["background", "foreground"] },
  header: {
    label: "Header",
    tokens: [
      "background",
      "foreground",
      "border",
      "muted",
      "accent-foreground",
    ],
  },
  galleryTile: {
    label: "Gallery tile",
    tokens: ["card", "card-foreground", "border", "background"],
  },
  galleryTileTitle: {
    label: "Gallery title strip",
    tokens: ["primary", "primary-foreground"],
  },
  postCard: {
    label: "Post card",
    tokens: ["card", "card-foreground", "border", "primary"],
  },
  article: {
    label: "Article",
    tokens: [
      "background",
      "foreground",
      "border",
      "muted-foreground",
      "primary",
    ],
  },
  articleTags: { label: "Category tags", tokens: ["accent", "accent-foreground"] },
  articleNavigation: {
    label: "Article navigation",
    tokens: ["primary", "primary-foreground", "border"],
  },
  footer: {
    label: "Footer",
    tokens: ["muted", "muted-foreground", "border", "foreground"],
  },
  contact: {
    label: "Contact page",
    tokens: ["background", "foreground", "muted-foreground", "border"],
  },
  contactForm: {
    label: "Contact form",
    tokens: [
      "card",
      "card-foreground",
      "border",
      "input",
      "ring",
      "primary",
      "primary-foreground",
      "destructive",
      "destructive-foreground",
    ],
  },
  notFound: {
    label: "404 page",
    tokens: [
      "background",
      "foreground",
      "muted-foreground",
      "primary",
      "primary-foreground",
    ],
  },
} as const satisfies Record<string, ThemePreviewRegion>;

export type ThemePreviewRegionId = keyof typeof THEME_PREVIEW_REGIONS;

/** Tokens with a typo would silently disappear from the inspector. */
export const INVALID_REGION_TOKENS: string[] = Object.entries(
  THEME_PREVIEW_REGIONS,
).flatMap(([, region]) =>
  region.tokens.filter((token) => !isThemeTokenName(token)),
);

export interface ThemePreviewRegionAttributes {
  "data-theme-region": string;
  "data-theme-region-label": string;
  "data-theme-tokens": string;
}

/**
 * Spreadable `data-*` attributes for a region. Kept as strings so Astro
 * templates and React elements can both consume them.
 */
export function themeRegion(id: ThemePreviewRegionId): ThemePreviewRegionAttributes {
  const region = THEME_PREVIEW_REGIONS[id];
  return {
    "data-theme-region": id,
    "data-theme-region-label": region.label,
    "data-theme-tokens": region.tokens.join(" "),
  };
}
