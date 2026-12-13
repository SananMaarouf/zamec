import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Box,
  Button,
  Card,
  Dialog,
  Flex,
  PortalProvider,
  Spinner,
  Stack,
  Text,
} from "@sanity/ui";
import {
  createApplyMessage,
  createInteractionMessage,
  createPingMessage,
  loopbackSiteUrl,
  normalizePreviewSiteUrl,
  parseSiteToStudioMessage,
  withThemePreviewParams,
  type ThemePreviewInteraction,
  type ThemePreviewMode,
  type ThemePreviewRegionMessage,
} from "../../lib/theme-preview-protocol";
import { THEME_TOKENS } from "../../lib/theme-tokens";
import { toPickerValue } from "./color-swatch-input";

export interface SiteThemePreviewProps {
  /** Fixed palette mode: the palette the dialog was opened from. */
  mode: ThemePreviewMode;
  /** Effective palette keyed by CSS token name (stored value or fallback). */
  palette: Record<string, string>;
  /** Tokens that have an explicit stored value (i.e. can be reset). */
  storedTokens: ReadonlySet<string>;
  readOnly: boolean;
  onEdit: (token: string, hex: string) => void;
  onReset: (token: string) => void;
  onClose: () => void;
}

type PreviewStatus = "unsupported" | "loading" | "ready" | "timeout";

const TOKEN_BY_NAME = new Map(THEME_TOKENS.map((token) => [token.name, token]));

/** The site's desktop layout breakpoint is `lg` (1024px). */
const DESKTOP_PREVIEW_WIDTH = 1280;
/** The existing iPhone-width responsive preview target. */
const PHONE_PREVIEW_WIDTH = 390;
/** Compact Pick-colors inspector column. */
const PICK_INSPECTOR_WIDTH = 300;
/** Content width below which Pick stacks instead of splitting into two columns. */
const PICK_SIDE_BY_SIDE_MIN_WIDTH = 1000;

/**
 * Desktop mode must always expose a real desktop CSS viewport to the site,
 * even when the Studio window (or the dialog) is narrower than `lg`. The iframe
 * therefore keeps a virtual width of at least 1280 CSS pixels and is scaled
 * down visually with a CSS transform. When the available area is genuinely wide
 * enough, no transform is applied at all.
 */
interface PreviewFrameLayout {
  /** CSS width handed to the iframe (before the visual transform). */
  virtualWidth: number;
  /** Visual scale applied with `transform: scale()`. */
  scale: number;
  /** Horizontal offset, used to centre the fixed-width phone frame. */
  offsetX: number;
}

function previewFrameLayout(
  availableWidth: number,
  phone: boolean,
): PreviewFrameLayout {
  if (phone) {
    const scale =
      availableWidth > 0
        ? Math.min(1, availableWidth / PHONE_PREVIEW_WIDTH)
        : 0;
    return {
      virtualWidth: PHONE_PREVIEW_WIDTH,
      scale,
      offsetX:
        availableWidth > PHONE_PREVIEW_WIDTH
          ? (availableWidth - PHONE_PREVIEW_WIDTH) / 2
          : 0,
    };
  }

  // Wide enough: use the natural full width, unscaled.
  if (availableWidth >= DESKTOP_PREVIEW_WIDTH) {
    return { virtualWidth: availableWidth, scale: 1, offsetX: 0 };
  }

  return {
    virtualWidth: DESKTOP_PREVIEW_WIDTH,
    scale: availableWidth > 0 ? availableWidth / DESKTOP_PREVIEW_WIDTH : 0,
    offsetX: 0,
  };
}

/**
 * The Studio preview URL is the real Astro site. In local development it
 * defaults to the standard Astro port on the Studio's loopback hostname; a
 * hosted Studio must set `SANITY_STUDIO_THEME_PREVIEW_URL`.
 */
function resolvePreviewSiteUrl(): string | null {
  const fromImportMeta = (
    import.meta as ImportMeta & {
      env?: { SANITY_STUDIO_THEME_PREVIEW_URL?: string };
    }
  ).env?.SANITY_STUDIO_THEME_PREVIEW_URL;

  const fromProcess =
    typeof process !== "undefined"
      ? process.env.SANITY_STUDIO_THEME_PREVIEW_URL
      : undefined;

  const configured = normalizePreviewSiteUrl(fromImportMeta ?? fromProcess);
  if (configured) return configured;

  return loopbackSiteUrl(window.location.hostname);
}

const statusLabel: Record<PreviewStatus, string> = {
  unsupported: "Preview URL not configured",
  loading: "Connecting to the site…",
  ready: "Connected",
  timeout: "No response from the site",
};

/**
 * Large, accessible preview dialog for the Theme palette inputs.
 *
 * Browse mode navigates the real site normally (the site bridge preserves the
 * preview marker). Pick colors mode turns annotated site regions into targets:
 * clicking one reports its whitelisted tokens, which are edited here with the
 * browser's native color control. Nothing here writes to Sanity directly — the
 * parent input receives ordinary form patches.
 */
export function SiteThemePreview(props: SiteThemePreviewProps) {
  const { mode, palette, storedTokens, readOnly, onEdit, onReset, onClose } =
    props;

  const siteUrl = useMemo(resolvePreviewSiteUrl, []);
  const targetOrigin = useMemo(() => {
    if (!siteUrl) return null;
    try {
      return new URL(siteUrl).origin;
    } catch {
      return null;
    }
  }, [siteUrl]);

  const [interaction, setInteraction] =
    useState<ThemePreviewInteraction>("browse");
  const [phone, setPhone] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadGeneration, setLoadGeneration] = useState(0);
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<PreviewStatus>(
    siteUrl ? "loading" : "unsupported",
  );
  const [region, setRegion] = useState<ThemePreviewRegionMessage | null>(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const previewRowRef = useRef<HTMLDivElement>(null);
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const [rowWidth, setRowWidth] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const latest = useRef({ mode, palette, interaction });
  latest.current = { mode, palette, interaction };

  // Measure the real content width instead of trusting media queries: the
  // dialog can be narrower than the Studio window, and Pick changes the space
  // available to the preview. ResizeObserver keeps both numbers current.
  useLayoutEffect(() => {
    if (!siteUrl) return;
    const row = previewRowRef.current;
    const viewport = previewViewportRef.current;
    if (!row || !viewport) return;

    const measure = () => {
      setRowWidth(row.clientWidth);
      setViewportWidth(viewport.clientWidth);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [siteUrl]);

  const sideBySide =
    interaction === "pick" && rowWidth >= PICK_SIDE_BY_SIDE_MIN_WIDTH;
  const frame = previewFrameLayout(viewportWidth, phone);
  const frameReady = viewportWidth > 0;

  const post = useCallback(
    (message: unknown) => {
      if (!targetOrigin) return;
      iframeRef.current?.contentWindow?.postMessage(message, targetOrigin);
    },
    [targetOrigin],
  );

  const sendCurrent = useCallback(() => {
    const current = latest.current;
    post(createApplyMessage(current.mode, current.palette));
    post(createInteractionMessage(current.interaction));
  }, [post]);

  // Attach the strict message listener before assigning the iframe src. A ready
  // message can only come from this iframe window and the exact target origin.
  useEffect(() => {
    if (!targetOrigin) return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (event.origin !== targetOrigin) return;

      const message = parseSiteToStudioMessage(event.data);
      if (!message) return;

      if (message.type === "theme-preview:ready") {
        setReady(true);
        setStatus("ready");
        sendCurrent();
        return;
      }

      setRegion(message);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [targetOrigin, sendCurrent]);

  const buildUrl = useCallback(
    (path: string, nextMode: ThemePreviewMode) => {
      if (!siteUrl) return null;
      const url = new URL(path, siteUrl);
      return withThemePreviewParams(url, nextMode).toString();
    },
    [siteUrl],
  );

  // First load and mode changes rebuild the initial src. Navigation and retry
  // set `src` themselves; `reloadKey` only remounts the iframe, so it must not
  // reset the URL back to Home here.
  useEffect(() => {
    if (!siteUrl) {
      setSrc(null);
      setStatus("unsupported");
      return;
    }
    setSrc(buildUrl(".", mode));
    setReady(false);
    setStatus("loading");
    setRegion(null);
  }, [siteUrl, mode, buildUrl]);

  // Handshake timeout. A site whose bridge is inactive (no matching Studio
  // origin, framing blocked, server down) gets an explicit retry instead of an
  // endless spinner. Each iframe load starts a fresh generation, so a late load
  // after an earlier timeout restarts the wait instead of staying stuck.
  useEffect(() => {
    if (!siteUrl || ready) return;
    const timer = window.setTimeout(() => {
      setStatus((current) => (current === "ready" ? current : "timeout"));
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [siteUrl, ready, loadGeneration, src]);

  // Apply draft values when the palette changes; re-sent after every ready.
  const paletteKey = JSON.stringify(palette);
  useEffect(() => {
    if (!ready) return;
    post(createApplyMessage(mode, palette));
    // `paletteKey` captures palette identity without re-running on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteKey, mode, ready, post]);

  useEffect(() => {
    if (!ready) return;
    post(createInteractionMessage(interaction));
  }, [interaction, ready, post]);

  const retry = () => {
    setReady(false);
    setStatus("loading");
    setRegion(null);
    // Reload the current page; bumping the generation also restarts the wait
    // even if this iframe never fires another load event (server still down).
    setLoadGeneration((generation) => generation + 1);
    setReloadKey((key) => key + 1);
  };

  const navigate = (path: string) => {
    const next = buildUrl(path, mode);
    if (!next) return;
    setReady(false);
    setStatus("loading");
    setRegion(null);
    setSrc(next);
    setReloadKey((key) => key + 1);
  };

  const tokenDetail = (tokenName: string) => {
    const value = palette[tokenName] ?? "#000000";
    return { value, token: TOKEN_BY_NAME.get(tokenName) };
  };

  return (
    // Portal to document.body. Studio's pane layout is its own stacking
    // context, so a Dialog portaled inside it sits below the sticky document
    // toolbar no matter how large the Dialog's own z-index is.
    <PortalProvider>
      <Dialog
        id="theme-site-preview"
        // Fixed positioning escapes a Studio pane context whose `absolute`
        // positioning would otherwise shrink the dialog below the viewport width.
        position="fixed"
        width={5}
        header={
          <Flex align="center" justify="space-between" gap={4}>
            <Stack gap={2}>
              <Text size={2} weight="semibold">
                Site preview — {mode === "dark" ? "Dark mode" : "Light mode"}
              </Text>
              <Text muted size={1}>
                Real published pages. This draft palette is applied only inside
                the iframe; use Publish and a site rebuild to change the live
                site.
              </Text>
            </Stack>
          </Flex>
        }
        onClose={onClose}
        footer={
          <Flex align="center" justify="space-between" gap={4} wrap="wrap">
            <Text muted size={1}>
              {statusLabel[status]}
              {status === "ready" && interaction === "pick"
                ? " — click a region in the site to choose its colors."
                : ""}
            </Text>
            <Button text="Close preview" mode="ghost" onClick={onClose} />
          </Flex>
        }
      >
        <Stack
          gap={4}
          style={{
            // DialogCard shrink-wraps to its content; give it a deliberate,
            // viewport-relative width so the preview uses the available room.
            width: "min(calc(100vw - 64px), 1600px)",
            maxWidth: "100%",
            minWidth: 0,
          }}
        >
          <Flex align="center" justify="space-between" gap={3} wrap="wrap">
            <Flex gap={2} wrap="wrap">
              <Button
                text="Browse"
                mode={interaction === "browse" ? "default" : "ghost"}
                tone={interaction === "browse" ? "primary" : "default"}
                aria-pressed={interaction === "browse"}
                onClick={() => {
                  setInteraction("browse");
                  setRegion(null);
                }}
              />
              <Button
                text="Pick colors"
                mode={interaction === "pick" ? "default" : "ghost"}
                tone={interaction === "pick" ? "primary" : "default"}
                aria-pressed={interaction === "pick"}
                onClick={() => setInteraction("pick")}
              />
            </Flex>
  
            <Flex gap={2} wrap="wrap" align="center">
              <Button
                text="Home"
                mode="ghost"
                disabled={!siteUrl}
                onClick={() => navigate(".")}
              />
              <Button
                text="Contact"
                mode="ghost"
                disabled={!siteUrl}
                onClick={() => navigate("contact")}
              />
              <Button
                text="Desktop"
                mode={phone ? "ghost" : "default"}
                aria-pressed={!phone}
                onClick={() => setPhone(false)}
              />
              <Button
                text="Phone"
                mode={phone ? "default" : "ghost"}
                aria-pressed={phone}
                onClick={() => setPhone(true)}
              />
              <Button
                text="Reload"
                mode="ghost"
                disabled={!siteUrl}
                onClick={retry}
              />
            </Flex>
          </Flex>
  
          {!siteUrl ? (
            <Card padding={4} tone="caution" border>
              <Stack gap={3}>
                <Text weight="semibold">Preview URL not configured</Text>
                <Text size={1}>
                  Set <code>SANITY_STUDIO_THEME_PREVIEW_URL</code> to the URL of
                  the running Astro site (for example{" "}
                  <code>http://localhost:4321</code>), then reload the Studio.
                </Text>
                <Text size={1} muted>
                  The site must also list this Studio's exact origin in{" "}
                  <code>PUBLIC_THEME_STUDIO_ORIGIN</code>.
                </Text>
              </Stack>
            </Card>
          ) : (
            <Flex
              ref={previewRowRef}
              gap={4}
              align="stretch"
              direction={sideBySide ? "row" : "column"}
              style={{ minWidth: 0 }}
            >
              <Box
                style={{
                  minWidth: 0,
                  flex: sideBySide ? "1 1 0" : "1 1 auto",
                }}
              >
                <div
                  ref={previewViewportRef}
                  style={{
                    position: "relative",
                    height: "min(74vh, 900px)",
                    minHeight: 460,
                    overflow: "hidden",
                    borderRadius: 8,
                    background: "#e9e9e9",
                  }}
                >
                  {src ? (
                    <iframe
                      key={reloadKey}
                      ref={iframeRef}
                      title={`Site preview (${mode} mode, ${
                        interaction === "pick" ? "pick colors" : "browse"
                      })`}
                      src={src}
                      sandbox="allow-scripts allow-same-origin"
                      referrerPolicy="no-referrer"
                      onLoad={() => {
                        // Every iframe load is a new navigation: drop any
                        // region picked on the previous page and re-arm the
                        // handshake wait. The explicit ping closes the race
                        // where this load event fires before the child
                        // bridge's own listener is attached.
                        setReady(false);
                        setStatus("loading");
                        setRegion(null);
                        setLoadGeneration((generation) => generation + 1);
                        post(createPingMessage());
                      }}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: frame.offsetX,
                        display: "block",
                        // A real desktop/phone CSS viewport, then scaled down
                        // visually so the site's own breakpoints see the target
                        // width even in a narrow dialog. The compensating height
                        // keeps the scaled frame exactly filling the viewport.
                        width: frame.virtualWidth,
                        // Studio's global iframe rule caps width at 100%; the
                        // virtual viewport must win so desktop breakpoints apply.
                        maxWidth: "none",
                        height:
                          frame.scale > 0
                            ? `calc(100% / ${frame.scale})`
                            : "100%",
                        border: 0,
                        background: "#ffffff",
                        transform: `scale(${frame.scale})`,
                        transformOrigin: "top left",
                        visibility: frameReady ? "visible" : "hidden",
                        boxShadow: phone
                          ? "0 12px 40px rgba(0,0,0,0.18)"
                          : undefined,
                      }}
                    />
                  ) : null}
  
                  {(status === "loading" || status === "timeout") && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 24,
                        background:
                          status === "loading"
                            ? "rgba(255,255,255,0.72)"
                            : "rgba(255,255,255,0.92)",
                        backdropFilter: "blur(2px)",
                      }}
                    >
                      <Card padding={4} border>
                        <Stack gap={3}>
                          <Flex justify="center">
                            {status === "loading" ? (
                              <Spinner muted />
                            ) : (
                              <Text weight="semibold">
                                The preview did not connect
                              </Text>
                            )}
                          </Flex>
                          <Text size={1} muted>
                            {status === "loading"
                              ? "Loading the real site…"
                              : "Check that the site is running and allows this Studio origin to frame it."}
                          </Text>
                          {status === "timeout" && (
                            <Button text="Retry" tone="primary" onClick={retry} />
                          )}
                        </Stack>
                      </Card>
                    </div>
                  )}
                </div>
              </Box>
  
              {interaction === "pick" && (
                <Card
                  padding={4}
                  border
                  style={{
                    minWidth: 0,
                    // Compact inspector beside the preview only when measured
                    // room allows it; otherwise it stacks under the preview.
                    flex: sideBySide
                      ? `0 0 ${PICK_INSPECTOR_WIDTH}px`
                      : "1 1 auto",
                    maxHeight: sideBySide ? "min(74vh, 900px)" : "42vh",
                    overflowY: "auto",
                  }}
                >
                  <Stack gap={4}>
                    <Stack gap={2}>
                      <Text size={1} weight="semibold">
                        {region?.label ?? "Pick a site region"}
                      </Text>
                      <Text size={0} muted>
                        {region
                          ? `Colors used by “${region.label}”.`
                          : "Hover the site to see selectable regions, then click one to edit the colors it actually uses."}
                      </Text>
                    </Stack>
  
                    {region?.tokens.map((tokenName) => {
                      const { value, token } = tokenDetail(tokenName);
                      const label = token?.label ?? tokenName;
                      const isStored = storedTokens.has(tokenName);
                      return (
                        <Stack key={tokenName} gap={2}>
                          <Flex align="center" gap={3}>
                            <input
                              type="color"
                              aria-label={`${label} color (${tokenName})`}
                              title={`${label}: ${value}`}
                              disabled={readOnly}
                              value={toPickerValue(value)}
                              onChange={(event) =>
                                onEdit(tokenName, event.currentTarget.value)
                              }
                              style={{
                                background: "none",
                                border: "none",
                                cursor: readOnly ? "default" : "pointer",
                                flex: "none",
                                height: 36,
                                padding: 0,
                                width: 48,
                              }}
                            />
                            <Stack gap={1} style={{ minWidth: 0 }}>
                              <Text size={1} weight="medium">
                                {label}
                              </Text>
                              <Text
                                size={0}
                                muted
                                style={{
                                  fontFamily: "monospace",
                                  overflowWrap: "anywhere",
                                }}
                              >
                                {value.toUpperCase()}
                                {isStored ? "" : " · starter"}
                              </Text>
                            </Stack>
                          </Flex>
                          <Flex align="center" justify="space-between" gap={2}>
                            <Text size={0} muted>
                              --{tokenName}
                            </Text>
                            <Button
                              text="Reset"
                              mode="ghost"
                              fontSize={0}
                              disabled={readOnly || !isStored}
                              title={
                                isStored
                                  ? "Use this palette's starter color"
                                  : "Already using the starter color"
                              }
                              onClick={() => onReset(tokenName)}
                            />
                          </Flex>
                        </Stack>
                      );
                    })}
                  </Stack>
                </Card>
              )}
            </Flex>
          )}
        </Stack>
      </Dialog>
    </PortalProvider>
  );
}
