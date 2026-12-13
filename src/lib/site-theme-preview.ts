/**
 * Browser bridge for the Studio site preview.
 *
 * Loaded on every page from `Layout.astro`. The marker and an authorised Studio
 * origin are necessary but not sufficient: the bridge makes no page changes
 * until it has received a valid `theme-preview:apply` from the exact parent
 * origin. Until that strict handshake the page behaves normally.
 *
 * It never reads draft content, never calls the Sanity API, and never writes
 * CMS state. The Studio sends draft palette values; this module applies them as
 * inline custom properties on `<html>` and re-applies them after every
 * intra-site navigation via a `theme-preview:ready` handshake.
 *
 * Only the exact Studio origin may post to us, and every reply is addressed to
 * that same exact origin. External/target-blank navigation, theme-switch
 * localStorage writes, and form submissions are blocked once active. Ordinary
 * links still navigate normally in Browse mode with the marker preserved.
 */

import {
  LOOPBACK_STUDIO_ORIGINS,
  THEME_PREVIEW_HANDSHAKE_STORAGE_KEY,
  createReadyMessage,
  createRegionMessage,
  isLoopbackHostname,
  isThemePreviewSearch,
  normalizeStudioOrigin,
  parseStudioToSiteMessage,
  sanitizeTokenList,
  themePreviewModeFromSearch,
  withThemePreviewParams,
  type ThemePreviewInteraction,
  type ThemePreviewMode,
} from "./theme-preview-protocol.ts";

const PICKING_CLASS = "theme-preview-picking";
const SELECTED_CLASS = "theme-preview-selected";

function resolveStudioOrigins(): string[] {
  const configured = normalizeStudioOrigin(
    import.meta.env.PUBLIC_THEME_STUDIO_ORIGIN,
  );
  if (configured) return [configured];

  // Local development only: the standard Studio port on loopback. This is not
  // a wildcard — a deployed site with no PUBLIC_THEME_STUDIO_ORIGIN stays off.
  return isLoopbackHostname(window.location.hostname)
    ? [...LOOPBACK_STUDIO_ORIGINS]
    : [];
}

function installSelectionStyles(): void {
  // A static stylesheet owned by the bridge. No CSS or HTML from postMessage is
  // ever injected into the page.
  const style = document.createElement("style");
  style.dataset.themePreviewStyle = "1";
  style.textContent = `
html.${PICKING_CLASS} [data-theme-region] {
  cursor: crosshair !important;
  outline: 2px dashed #2276fc;
  outline-offset: -2px;
}
html.${PICKING_CLASS} [data-theme-region]:hover {
  outline-style: solid;
}
html.${PICKING_CLASS} [data-theme-region].${SELECTED_CLASS} {
  outline: 3px solid #c96442;
  outline-offset: -3px;
}
`;
  document.head.appendChild(style);
}

function start(): void {
  if (window.parent === window) return;
  if (!isThemePreviewSearch(window.location.search)) return;

  const studioOrigins = resolveStudioOrigins();
  if (!studioOrigins.length) return;

  const root = document.documentElement;
  let mode: ThemePreviewMode =
    themePreviewModeFromSearch(window.location.search) ?? "light";
  let interaction: ThemePreviewInteraction = "browse";
  let selected: HTMLElement | null = null;
  let activated = false;

  const broadcast = (message: unknown): void => {
    // Fixed targetOrigin per candidate. The browser only delivers to the parent
    // when its origin matches, so a third-party framing page never receives the
    // draft palette or even the ready ping.
    for (const origin of studioOrigins) {
      window.parent.postMessage(message, origin);
    }
  };

  const sendReady = (): void => {
    broadcast(createReadyMessage(window.location.href));
  };

  const clearSelected = (): void => {
    selected?.classList.remove(SELECTED_CLASS);
    selected = null;
  };

  const applyPalette = (
    nextMode: ThemePreviewMode,
    palette: Record<string, string>,
  ): void => {
    mode = nextMode;
    root.dataset.themePreviewMode = nextMode;
    root.style.colorScheme = nextMode;
    root.classList.toggle("dark", nextMode === "dark");
    for (const [token, hex] of Object.entries(palette)) {
      root.style.setProperty(`--${token}`, hex);
    }
  };

  const setInteraction = (next: ThemePreviewInteraction): void => {
    interaction = next;
    root.classList.toggle(PICKING_CLASS, next === "pick");
    if (next !== "pick") clearSelected();
  };

  function findRegion(target: EventTarget | null): HTMLElement | null {
    return target instanceof Element
      ? (target.closest("[data-theme-region]") as HTMLElement | null)
      : null;
  }

  function pickRegion(target: EventTarget | null): void {
    const region = findRegion(target);
    if (!region) return;
    const tokens = sanitizeTokenList(region.dataset.themeTokens ?? "");
    if (!tokens.length) return;
    const message = createRegionMessage(
      region.dataset.themeRegion ?? "region",
      region.dataset.themeRegionLabel ?? region.dataset.themeRegion ?? "Region",
      tokens,
    );
    if (!message) return;
    clearSelected();
    selected = region;
    region.classList.add(SELECTED_CLASS);
    broadcast(message);
  }

  const isPreviewablePage = (url: URL): boolean => {
    const last = url.pathname.split("/").pop() ?? "";
    const match = /\.([a-z0-9]+)$/i.exec(last);
    return !match || match[1].toLowerCase() === "html";
  };

  const click = (event: MouseEvent): void => {
    if (event.defaultPrevented) return;
    const target = event.target;

    // The published theme switch must not write the visitor's localStorage (or
    // flip the fixed preview mode) while embedded.
    if (
      target instanceof Element &&
      target.closest('[role="switch"][aria-label="Dark mode"]')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const anchor =
      target instanceof Element
        ? (target.closest("a[href]") as HTMLAnchorElement | null)
        : null;

    if (interaction === "pick") {
      event.preventDefault();
      event.stopImmediatePropagation();
      pickRegion(target);
      return;
    }

    if (!anchor) return;

    const rawHref = anchor.getAttribute("href");
    if (!rawHref || rawHref.startsWith("#")) return;

    let url: URL;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch {
      event.preventDefault();
      return;
    }

    // Never leave the site: external links, target=_blank, downloads, mailto,
    // tel, javascript, and non-HTML assets are all suppressed.
    if (
      (anchor.target && anchor.target !== "_self") ||
      anchor.hasAttribute("download") ||
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.origin !== window.location.origin ||
      !isPreviewablePage(url)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    // Same-origin page: navigate normally, but keep the marker and fixed mode.
    anchor.href = withThemePreviewParams(url, mode).toString();
  };

  // Page modifications that only belong to an authorised preview start here,
  // after the first strict `apply` message has been validated.
  const activate = (): void => {
    if (activated) return;
    activated = true;
    // Let the inline head script honour the query-fixed mode on later
    // intra-site navigations only after this strict handshake.
    try {
      window.sessionStorage.setItem(THEME_PREVIEW_HANDSHAKE_STORAGE_KEY, "1");
    } catch {
      // Storage may be unavailable; the next page just starts from the stored
      // visitor preference until the fresh `apply` message arrives.
    }
    root.dataset.themePreview = "1";
    installSelectionStyles();
    document.addEventListener("click", click, true);
    // Forms (notably the Formspree contact form) must not send while
    // previewing. Capture-phase stop also prevents React's onSubmit.
    document.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      true,
    );
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    if (!studioOrigins.includes(event.origin)) return;
    const message = parseStudioToSiteMessage(event.data);
    if (!message) return;

    if (message.type === "theme-preview:ping") {
      // Studio probes on every iframe load; answer with the current page's
      // readiness. This is the race-safe alternative to a child-initiated
      // ready that may have been sent before the Studio listener attached.
      sendReady();
      return;
    }

    if (message.type === "theme-preview:apply") {
      activate();
      applyPalette(message.mode, message.palette);
      return;
    }

    if (message.type === "theme-preview:interaction" && activated) {
      setInteraction(message.interaction);
    }
  });

  // A page load (including an intra-site navigation) announces itself; the
  // Studio responds with the latest palette. The Studio also re-arms its own
  // timeout on every iframe load, so a page that fails to handshake is visible.
  sendReady();
  if (document.readyState !== "complete") {
    // Deferred so the Studio's iframe `load` handler resets its per-navigation
    // wait first; the fresh ready then clears it.
    window.addEventListener("load", () => window.setTimeout(sendReady, 0), {
      once: true,
    });
  }

  // Keep the marker on browser-restored pages and ask again for the palette.
  window.addEventListener("pageshow", () => {
    if (!isThemePreviewSearch(window.location.search)) return;
    sendReady();
  });
}

start();
