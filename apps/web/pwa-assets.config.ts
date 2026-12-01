import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

/**
 * Generates the PWA icons (favicon.ico, 64/192/512 px, maskable, Apple touch icon) next to
 * public/icon.svg. Run after changing the icon:  pnpm --filter @qg/web run generate-pwa-assets
 * The PNGs are committed, so builds never need the native image library.
 */
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#171717' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#171717' } },
  },
  images: ['public/icon.svg'],
});
