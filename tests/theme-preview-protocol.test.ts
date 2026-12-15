import assert from "node:assert/strict";
import { test } from "node:test";

import {
  LOOPBACK_STUDIO_ORIGINS,
  THEME_PREVIEW_PROTOCOL_VERSION,
  resolveFrameAncestorOrigins,
  createApplyMessage,
  createPingMessage,
  createReadyMessage,
  createRegionMessage,
  isThemePreviewSearch,
  normalizePreviewHex,
  normalizeStudioOrigin,
  parseSiteToStudioMessage,
  parseStudioToSiteMessage,
  sanitizePalette,
  sanitizeTokenList,
  themePreviewModeFromSearch,
  withThemePreviewParams,
} from "../src/lib/theme-preview-protocol.ts";
import {
  INVALID_REGION_TOKENS,
  THEME_PREVIEW_REGIONS,
  themeRegion,
} from "../src/lib/theme-preview-regions.ts";

test("normalizePreviewHex accepts only CSS hex colors", () => {
  assert.equal(normalizePreviewHex("#ABC"), "#abc");
  assert.equal(normalizePreviewHex(" #aabbcc "), "#aabbcc");
  assert.equal(normalizePreviewHex("#aabbccdd"), "#aabbccdd");
  for (const bad of [
    "red",
    "rgb(1,2,3)",
    "var(--primary)",
    "#12",
    "#gggggg",
    "url(javascript:alert(1))",
    "#fff;color:red",
    null,
    42,
  ]) {
    assert.equal(normalizePreviewHex(bad), null);
  }
});

test("sanitizePalette drops unknown tokens and invalid values", () => {
  assert.deepEqual(
    sanitizePalette({
      background: "#ABC",
      "card-foreground": "#112233",
      "not-a-token": "#ffffff",
      primary: "red",
      border: 12,
    }),
    { background: "#abc", "card-foreground": "#112233" },
  );
  assert.deepEqual(sanitizePalette(null), {});
});

test("apply messages are strict about version, token allowlist and hex", () => {
  const good = {
    type: "theme-preview:apply",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
    mode: "dark",
    palette: { background: "#262624", primary: "#d97757" },
  };
  assert.deepEqual(parseStudioToSiteMessage(good), good);

  for (const bad of [
    { ...good, version: 999 },
    { ...good, mode: "sepia" },
    { ...good, palette: { background: "#262624", "evil-token": "#fff" } },
    { ...good, palette: { background: "red" } },
    { ...good, palette: {} },
    { ...good, palette: "nope" },
    null,
    "apply",
  ]) {
    assert.equal(parseStudioToSiteMessage(bad), null);
  }
});

test("interaction messages are a fixed two-value enum", () => {
  assert.deepEqual(
    parseStudioToSiteMessage({
      type: "theme-preview:interaction",
      version: THEME_PREVIEW_PROTOCOL_VERSION,
      interaction: "pick",
    }),
    {
      type: "theme-preview:interaction",
      version: THEME_PREVIEW_PROTOCOL_VERSION,
      interaction: "pick",
    },
  );
  assert.equal(
    parseStudioToSiteMessage({
      type: "theme-preview:interaction",
      version: THEME_PREVIEW_PROTOCOL_VERSION,
      interaction: "delete",
    }),
    null,
  );
});

test("site messages reject spoofed or malformed region data", () => {
  const ready = createReadyMessage("http://localhost:4321/");
  assert.deepEqual(parseSiteToStudioMessage(ready), ready);

  assert.equal(
    parseSiteToStudioMessage({
      type: "theme-preview:ready",
      version: 0,
      url: "x",
    }),
    null,
  );

  const region = createRegionMessage("header", "Header", [
    "background",
    "foreground",
    "unknown",
    "background",
  ]);
  assert.deepEqual(region?.tokens, ["background", "foreground"]);
  assert.deepEqual(parseSiteToStudioMessage(region), region);

  assert.equal(
    parseSiteToStudioMessage({
      ...region,
      tokens: ["not-a-token"],
    }),
    null,
  );
  assert.equal(
    parseSiteToStudioMessage({
      ...region,
      label: "",
    }),
    null,
  );
});

test("outbound apply sanitizes but still uses the protocol version", () => {
  const message = createApplyMessage("light", {
    background: "#FAF9F5",
    bogus: "#000000",
  });
  assert.deepEqual(message, {
    type: "theme-preview:apply",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
    mode: "light",
    palette: { background: "#faf9f5" },
  });
});

test("region token list is deduplicated and whitelisted", () => {
  assert.deepEqual(
    sanitizeTokenList("foreground  border\nforeground unknown"),
    ["foreground", "border"],
  );
  assert.deepEqual(sanitizeTokenList(undefined), []);
});

test("preview URL helpers preserve hash and set marker/mode", () => {
  const url = new URL("https://example.com/post/one?x=1#details");
  const next = withThemePreviewParams(url, "dark");
  assert.equal(next.searchParams.get("__themePreview"), "1");
  assert.equal(next.searchParams.get("__themePreviewMode"), "dark");
  assert.equal(next.searchParams.get("x"), "1");
  assert.equal(next.hash, "#details");
  assert.equal(isThemePreviewSearch(next.search), true);
  assert.equal(themePreviewModeFromSearch(next.search), "dark");
  assert.equal(themePreviewModeFromSearch("?__themePreviewMode=sepia"), null);
});

test("configured origins are exact HTTP(S) origins only", () => {
  assert.equal(
    normalizeStudioOrigin("https://studio.example.com"),
    "https://studio.example.com",
  );
  assert.equal(
    normalizeStudioOrigin("  https://studio.example.com:443/  "),
    "https://studio.example.com",
  );
  assert.equal(normalizeStudioOrigin("http://localhost:3333/"), "http://localhost:3333");
  assert.equal(normalizeStudioOrigin("http://127.0.0.1:3333"), "http://127.0.0.1:3333");
  assert.equal(normalizeStudioOrigin("http://[::1]:3333"), "http://[::1]:3333");
  assert.equal(normalizeStudioOrigin("ftp://example.com"), null);
  assert.equal(normalizeStudioOrigin("not a url"), null);

  for (const bad of [
    // Wildcards must never become a CSP frame-ancestors source.
    "https://*.example.com",
    "https://studio.*.com",
    "https://*",
    // Insecure for a non-loopback host.
    "http://studio.example.com",
    // Credentials, paths, query strings and fragments are not origins.
    "https://user:pass@studio.example.com",
    "https://user@studio.example.com",
    "https://studio.example.com/path",
    "https://studio.example.com/?next=1",
    "https://studio.example.com/#fragment",
    // Invalid hostname characters/shapes.
    "https://studio_example.com",
    "https://-studio.example.com",
    "https://studio-.example.com",
    "https://.example.com",
    "https://studio..example.com",
    "",
    null,
  ]) {
    assert.equal(normalizeStudioOrigin(bad), null, String(bad));
  }

  assert.deepEqual(LOOPBACK_STUDIO_ORIGINS, [
    "http://localhost:3333",
    "http://127.0.0.1:3333",
    "http://[::1]:3333",
  ]);
});

test("frame ancestors add at most one validated, deduplicated extra origin", () => {
  const studio = "https://zamec.sanity.studio";

  assert.deepEqual(resolveFrameAncestorOrigins(studio, undefined), {
    origins: [studio],
    invalidAncestor: false,
  });
  assert.deepEqual(resolveFrameAncestorOrigins(studio, ""), {
    origins: [studio],
    invalidAncestor: false,
  });
  // Trailing slash is the same origin; a Dashboard page URL is not an origin.
  assert.deepEqual(resolveFrameAncestorOrigins(studio, "https://www.sanity.io/"), {
    origins: [studio, "https://www.sanity.io"],
    invalidAncestor: false,
  });
  assert.deepEqual(
    resolveFrameAncestorOrigins(studio, "https://www.sanity.io/dashboard?x=1"),
    { origins: [studio], invalidAncestor: true },
  );
  assert.deepEqual(resolveFrameAncestorOrigins(studio, studio), {
    origins: [studio],
    invalidAncestor: false,
  });
  assert.deepEqual(resolveFrameAncestorOrigins(studio, "https://*.sanity.io"), {
    origins: [studio],
    invalidAncestor: true,
  });

  // A broken Studio origin always keeps the strict default, even with a valid
  // extra ancestor configured.
  assert.deepEqual(
    resolveFrameAncestorOrigins("https://zamec.sanity.studio/path", "https://www.sanity.io"),
    { origins: null, invalidAncestor: false },
  );
  assert.deepEqual(resolveFrameAncestorOrigins("", "https://www.sanity.io"), {
    origins: null,
    invalidAncestor: false,
  });
});

test("the Studio ping is a versioned probe the bridge can answer", () => {
  const ping = createPingMessage();
  assert.deepEqual(ping, {
    type: "theme-preview:ping",
    version: THEME_PREVIEW_PROTOCOL_VERSION,
  });
  assert.deepEqual(parseStudioToSiteMessage(ping), ping);
  assert.equal(parseStudioToSiteMessage({ ...ping, version: 999 }), null);
  assert.equal(parseStudioToSiteMessage({ type: "theme-preview:ping" }), null);
});

test("every annotated region uses real theme tokens", () => {
  assert.deepEqual(INVALID_REGION_TOKENS, []);
  for (const region of Object.values(THEME_PREVIEW_REGIONS)) {
    assert.ok(region.tokens.length > 0);
    assert.equal(new Set(region.tokens).size, region.tokens.length);
  }

  assert.deepEqual(themeRegion("header"), {
    "data-theme-region": "header",
    "data-theme-region-label": "Header",
    "data-theme-tokens": "background foreground border muted accent-foreground",
  });
});
