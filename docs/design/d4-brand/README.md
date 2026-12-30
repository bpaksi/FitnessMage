# D4: Fitness Mage brand artwork

Story [#23](https://github.com/bpaksi/FitnessMage/issues/23), following the approved [D1 identity](../d1-identity/README.md): dark only, ring-and-star mark, serif "Fitness Mage", no tagline.

## Source and output

| Source (SVG) | Output | Use |
|---|---|---|
| [`mark.svg`](../../../public/brand/mark.svg) | served as is | Ring-and-star symbol |
| [`wordmark.svg`](../../../public/brand/wordmark.svg) | served as is | Mark plus serif name |
| [`hero.svg`](../../../public/brand/hero.svg) | served as is | Decorative arc and treeline |
| `favicon.svg` | `src/app/favicon.ico` (16, 32, 48) | Browser tab. No orbit line, heavier ring |
| `icon.svg` | `public/icon-192.png`, `icon-512.png` | PWA `any` icons |
| `icon-maskable.svg` | `public/icon-maskable-192.png`, `icon-maskable-512.png` | PWA `maskable` icons |
| `icon-apple.svg` | `public/icons/apple-touch-icon.png` (180) | iOS home screen |

Regenerate the raster files with `node docs/design/d4-brand/export.mjs`.

The maskable mark has an outer radius of 172 on a 512 canvas, inside the 204.8 safe-zone radius (40% of the width).

Colors: night `#0b1424`, surface `#131f37`, parchment `#f4ecd9`, gold `#f0c46c`.

## Usage rules

- The wordmark and mark are drawn for dark backgrounds. There is no light-theme variant, because 2.0 is dark only. The raster icons and favicon carry their own night background, so they hold up on light browser and OS chrome.
- The hero is decoration. Give it `alt=""`; nothing may depend on seeing it. Let it be the first thing to shrink on short screens.
- All artwork is static, so there is no motion to reduce. Any motion added later must sit behind `prefers-reduced-motion: no-preference`.

## Origin and rights

- The mark, hero and icons are original vector drawings made for this project by an AI assistant (Claude) at the owner's direction. No stock art, clip art or traced work was used.
- The wordmark letters are outlines of [Crimson Text](https://github.com/googlefonts/Crimson) SemiBold, under the [SIL Open Font License 1.1](OFL-CrimsonText.txt). The license allows use in logos. No font file ships with the app.
- The repository owner may use and modify this artwork for Fitness Mage. Copyright protection for AI-assisted drawings can be limited, and no trademark search has been done.

## Future option (not built)

Seasonal and time-of-day variants of the hero (for example a dawn sky or a snow treeline) are possible later. They are out of scope for 2.0.

## Inspection

![Icons at 16 to 512 px, circular and safe-zone crops, wordmark and hero](inspection.png)

## Wired pages

The install page (browser and installed states), a 560 px tall screen with the hero hidden, landing and sign-in, in headless Chromium with reduced motion forced:

![Install, landing and sign-in pages with the new artwork](screens-wired.png)
