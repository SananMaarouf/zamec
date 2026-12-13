import { useRef, useState } from "react";
import { Button, Card, Flex, Grid, Stack, Text } from "@sanity/ui";
import {
  set,
  setIfMissing,
  unset,
  type FormPatch,
  type ObjectInputProps,
} from "sanity";
import {
  ADVANCED_GROUP,
  DEFAULT_DARK_PALETTE,
  DEFAULT_LIGHT_PALETTE,
  THEME_TOKENS,
} from "../../lib/theme-tokens";
import { normalizePreviewHex } from "../../lib/theme-preview-protocol";
import { toPickerValue } from "./color-swatch-input";
import { SiteThemePreview } from "./site-theme-preview";

const CORE_TOKENS = THEME_TOKENS.filter((t) => t.group !== ADVANCED_GROUP);
const ADVANCED_TOKENS = THEME_TOKENS.filter((t) => t.group === ADVANCED_GROUP);

/** Sanity token name (`card-foreground`) -> field name (`cardForeground`). */
const FIELD_FOR = new Map(THEME_TOKENS.map((t) => [t.name, t.field]));

/**
 * Custom input for `themePalette`: a swatch grid plus an action that opens the
 * real Astro site in a large preview dialog, then the regular fields below.
 *
 * Every swatch is editable in place — clicking one opens the browser color
 * picker and writes straight to the matching field. Shift-click (or the
 * dialog's Reset button) clears a token back to the starter color.
 *
 * Mode-agnostic on purpose — which starter palette unset tokens fall back to
 * comes from the field's `options.mode` (`dark`), so the dark object does not
 * preview with light defaults.
 */
export function PalettePreview(props: ObjectInputProps) {
  const values = (props.value ?? {}) as Record<string, unknown>;
  const readOnly = Boolean(props.readOnly);

  const mode = (props.schemaType.options as { mode?: string } | undefined)?.mode;
  const fallback =
    mode === "dark" ? DEFAULT_DARK_PALETTE : DEFAULT_LIGHT_PALETTE;

  // Values are keyed by Sanity field name (`cardForeground`), the rest of the
  // codebase talks in CSS token names (`card-foreground`). Only a valid hex
  // counts as "stored"; anything else falls through to the starter color.
  const stored = (tokenName: string): string | null => {
    const raw = values[FIELD_FOR.get(tokenName) ?? tokenName];
    const candidate =
      typeof raw === "string"
        ? raw
        : (raw as { hex?: unknown } | undefined)?.hex;
    return normalizePreviewHex(candidate);
  };

  const color = (tokenName: string) =>
    stored(tokenName) ??
    normalizePreviewHex(fallback[tokenName]) ??
    "transparent";

  // One shared, invisible <input type="color">. Its value is set imperatively
  // right before opening, because React state would not land before the dialog
  // reads the value.
  const pickerRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<string | null>(null);

  // Effective palette for the site dialog: every token resolves to its stored
  // value or the starter fallback for this mode.
  const effectivePalette: Record<string, string> = Object.fromEntries(
    THEME_TOKENS.map((token) => [token.name, color(token.name)]),
  );
  const storedTokens = new Set(
    THEME_TOKENS.filter((token) => stored(token.name) !== null).map(
      (token) => token.name,
    ),
  );

  const [previewOpen, setPreviewOpen] = useState(false);

  const commit = (field: string, hex: string) => {
    if (readOnly) return;
    const next = normalizePreviewHex(hex);
    if (!next) return;
    // Granular patches only: create the object type if the field has never been
    // filled, then set the one changed token.
    const patches: FormPatch[] = values._type
      ? []
      : [setIfMissing({ _type: props.schemaType.name })];
    patches.push(set(next, [field]));
    props.onChange(patches);
  };

  const clear = (field: string) => {
    if (readOnly) return;
    props.onChange(unset([field]));
  };

  const openPicker = (tokenName: string) => {
    if (readOnly) return;
    const field = FIELD_FOR.get(tokenName);
    const input = pickerRef.current;
    if (!field || !input) return;
    activeRef.current = field;
    input.value = toPickerValue(color(tokenName));
    input.click();
  };

  const editToken = (tokenName: string, hex: string) => {
    const field = FIELD_FOR.get(tokenName);
    if (field) commit(field, hex);
  };

  const resetToken = (tokenName: string) => {
    const field = FIELD_FOR.get(tokenName);
    if (field) clear(field);
  };

  return (
    <Stack gap={5}>
      <input
        ref={pickerRef}
        aria-hidden="true"
        tabIndex={-1}
        type="color"
        onChange={(event) => {
          const field = activeRef.current;
          if (field) commit(field, event.currentTarget.value);
        }}
        style={{
          height: 0,
          opacity: 0,
          pointerEvents: "none",
          position: "absolute",
          width: 0,
        }}
      />

      <Card padding={5} border>
        <Flex align="center" justify="space-between" gap={4} wrap="wrap">
          <Stack gap={2} style={{ flex: "1 1 18rem", minWidth: 0 }}>
            <Text size={2} weight="semibold">
              Preview on the real site
            </Text>
            <Text muted size={1}>
              Opens published pages with this draft palette applied locally in
              the preview. Browse the site, or switch to Pick colors and click a
              header, card, article, footer or form to edit the tokens it uses.
            </Text>
          </Stack>
          <Button
            text="Open site preview"
            tone="primary"
            onClick={() => setPreviewOpen(true)}
          />
        </Flex>
      </Card>

      <Text muted size={0}>
        Click any swatch below to change it. Shift-click a swatch to go back to
        the starter color. Reset in the site inspector also clears the stored
        token. The published site keeps its current colors until you publish and
        rebuild.
      </Text>

      <Grid gridTemplateColumns={[2, 2, 3]} gap={2}>
        {CORE_TOKENS.map((token) => {
          const value = stored(token.name);
          return (
            <Card key={token.name} padding={2} radius={2}>
              <button
                type="button"
                disabled={readOnly}
                onClick={(event) => {
                  if (event.shiftKey) {
                    clear(token.field);
                    return;
                  }
                  openPicker(token.name);
                }}
                title={`${token.label} — click to change (shift-click to reset)`}
                style={{
                  all: "unset",
                  alignItems: "center",
                  border: `1px solid ${color("border")}`,
                  borderRadius: 6,
                  boxSizing: "border-box",
                  cursor: readOnly ? "default" : "pointer",
                  display: "flex",
                  gap: 12,
                  opacity: value ? 1 : 0.6,
                  padding: 8,
                  width: "100%",
                }}
              >
                <span
                  style={{
                    background: value ?? "transparent",
                    border: `1px solid ${value ? "rgba(0,0,0,0.15)" : color("border")}`,
                    borderRadius: 4,
                    flex: "none",
                    height: 22,
                    width: 22,
                  }}
                />
                <Stack gap={2}>
                  <Text size={1} weight="medium">
                    {token.label}
                  </Text>
                  <Text muted size={0} style={{ fontFamily: "monospace" }}>
                    {value ? `${value.toUpperCase()} · --${token.name}` : "default"}
                  </Text>
                </Stack>
              </button>
            </Card>
          );
        })}
      </Grid>

      {/* Advanced tokens stay out of the way: one compact strip, no labels. */}
      <Stack gap={3}>
        <Text muted size={0}>
          Advanced tokens — {ADVANCED_TOKENS.length} more. Click any swatch to
          change it; the hex fields for every color sit under “Advanced” below.
        </Text>
        <Flex gap={2} wrap="wrap">
          {ADVANCED_TOKENS.map((token) => (
            <button
              key={token.name}
              type="button"
              disabled={readOnly}
              title={`--${token.name} · ${stored(token.name) ?? "default"} — click to change`}
              onClick={() => openPicker(token.name)}
              style={{
                all: "unset",
                background: color(token.name),
                border: `1px solid ${color("border")}`,
                borderRadius: 3,
                boxSizing: "border-box",
                cursor: readOnly ? "default" : "pointer",
                height: 16,
                width: 16,
              }}
            />
          ))}
        </Flex>
      </Stack>

      {props.renderDefault(props)}

      {previewOpen ? (
        <SiteThemePreview
          mode={mode === "dark" ? "dark" : "light"}
          palette={effectivePalette}
          storedTokens={storedTokens}
          readOnly={readOnly}
          onEdit={editToken}
          onReset={resetToken}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
    </Stack>
  );
}
