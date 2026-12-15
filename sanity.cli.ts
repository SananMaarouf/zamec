import { defineCliConfig } from "sanity/cli";

// The Studio (`sanity.config.ts`) reads SANITY_STUDIO_*; keep the CLI on the
// same project and dataset. PUBLIC_* stays as a fallback for existing local
// setups that only define the Astro variables.
const projectId =
  process.env.SANITY_STUDIO_PROJECT_ID ??
  process.env.PUBLIC_SANITY_PROJECT_ID ??
  "";
const dataset =
  process.env.SANITY_STUDIO_DATASET ??
  process.env.PUBLIC_SANITY_DATASET ??
  "";
const appId = process.env.SANITY_STUDIO_APP_ID;

export default defineCliConfig({
  api: {
    projectId,
    dataset,
  },
  // Only set when the existing hosted Studio app is known. Without it, the
  // local interactive `sanity deploy` flow can still create the first app.
  ...(appId ? { deployment: { appId } } : {}),
  typegen: {
    path: "./src/**/*.{ts,tsx,astro}",
    schema: "./schema.json",
    generates: "./src/sanity/sanity.types.ts",
  },
});
