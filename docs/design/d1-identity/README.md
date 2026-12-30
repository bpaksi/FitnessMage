# D1: Fitness Mage identity and daily workflow

Story [#19](https://github.com/bpaksi/FitnessMage/issues/19), part of roadmap [#2](https://github.com/bpaksi/FitnessMage/issues/2).

| | |
|---|---|
| **Status** | **Approved by owner** (2026-12-30). See [recorded decisions](#recorded-decisions). |
| Decision | Astrolabe's look with Fieldbook's one-tap usuals ("hybrid") |
| Changes to the app | None. This folder is design and documentation only. |

## Artifacts

- [`compare.html`](compare.html): the three directions on one synthetic day. GitHub shows its source, so download it or check out the branch and open the file. It needs no server or network.
- [`workflow-map.md`](workflow-map.md): old-to-new routes, entry points, keyboard paths and tap counts.
- [`screens/`](screens/): static captures for review on GitHub.

The toolbar in `compare.html` switches direction, screen (Today, Log, Edit, Week), state (typical, empty day, first run, above target) and single or side-by-side view. The same choices work as URL parameters, for example `compare.html?dir=fieldbook&screen=log&state=above`.

## The sample day

All data is invented. Saturday, March 13. Targets: 2,100 kcal, protein 140 g, carbs 230 g, fat 70 g, 8 glasses of water.

| Time | Entry (serving) | kcal | P | C | F | Tag |
|---|---|---:|---:|---:|---:|---|
| 07:40 | Overnight oats (1 jar) | 420 | 24 | 55 | 12 | Breakfast |
| 07:45 | Coffee with milk (12 fl oz) | 60 | 3 | 6 | 2 | none |
| 12:30 | Chicken grain bowl (1 bowl) | 610 | 46 | 62 | 18 | Lunch |
| 15:10 | Apple (1 medium) | 95 | 0 | 25 | 0 | none |
| | **Typical day** | **1,185** | **73** | **148** | **32** | |
| 18:45 | Salmon, rice and greens (1 plate) | 780 | 48 | 70 | 32 | Dinner |
| 20:10 | Dark chocolate (30 g) | 170 | 2 | 13 | 12 | none |
| 21:00 | Trail mix (60 g) | 300 | 8 | 27 | 19 | none |
| | **Above-target day** | **2,435** | **131** | **258** | **95** | |

Water is 4 of 8. Usuals are the oats, a Greek yogurt cup (170 g, 150 kcal) and the coffee.

## The three directions

| | Astrolabe | Fieldbook | Hybrid (approved) |
|---|---|---|---|
| Feel | Night sky: celestial progress arc over a forest silhouette | Ruled paper, botanical line art, pinned cards | Astrolabe's |
| Today leads with | Progress arc, then timeline | A large number, then pinned usuals | Progress arc, then usuals, then timeline |
| Repeat a usual | Log, pick, confirm | One tap | One tap |
| Log | Search and recent; choose then confirm | Pinned first, `+` on each row | Usuals first, `+` on each row |
| Week | Bar chart against target | Ledger table | Chart and ledger |
| Artwork cost for #23 | Arc and one landscape | Botanical set and paper texture | Same as Astrolabe |

![Today in all three directions](screens/compare-today.png)

More side by side: [Log](screens/compare-log.png), [Edit](screens/compare-edit.png), [Week](screens/compare-week.png).

## Decision and rationale

**Build the hybrid.**

1. **It is recognisably its own.** The arc, star and treeline can shrink to an app icon and grow to a desktop header. Neither the structure nor the look borrows from a calorie-counter's ring and meal buckets.
2. **It makes repeat logging the shortest path.** Usuals sit under the day's total, so a routine food is one tap with no screen change. Astrolabe alone needs three.
3. **It keeps data easy to read.** Flat dark surfaces carry the numbers. Fieldbook's paper rules and artwork compete with dense lists, and its illustrations take height a 320 px screen needs.
4. **It costs the least to move to.** The app is already dark (`#020817`), and the PWA theme colour and layouts assume it. Fieldbook would need every surface and chart recoloured.

**What the hybrid gives up**

- Fieldbook's warmth, and its better legibility in bright light. The hybrid as drawn is dark only.
- At 320 px the usuals push the timeline below the first screen. Show at most four usuals on Today.
- The landscape adds about 40 px that carry no information. It should be the first thing to shrink on short screens.

**Revisit if** outdoor legibility becomes a problem (a light theme, as in Fieldbook) or repeat logging turns out to be rare (plain Astrolabe).

## Identity

- **Name:** "Fitness Mage", with no tagline.
- **Wordmark:** option A in `compare.html`, a ring-and-star mark with a serif name. Option B (pressed leaf) suits Fieldbook only. Option C (type only) leaves the installed app without a symbol.
- **Language:** Today, Log, Week, Library, Settings. No quests, spells, ranks or streak talk. The character comes from art and type.
- **Type:** a system serif stack for headings and totals, system sans for everything else. No web fonts to download. Final fonts belong to #21.
- **Art:** every drawing here is original inline SVG made for this comparison. They are placeholders for #23, not finished brand assets.

### Starting palette for #21

| Role | Hybrid | Lowest contrast on its backgrounds |
|---|---|---|
| Background / surface | `#0b1424` / `#131f37` | |
| Text | `#f4ecd9` | 14.0:1 |
| Muted text | `#a9b7cf` | 7.1:1 |
| Accent (gold) | `#f0c46c` | 10.0:1 |
| Above target | `#ffa65c` | 8.5:1 |
| Protein / carbs / fat | `#ff9d8f` / `#8ec5ff` / `#e5d36a` | bars only, always labelled |

Ratios were computed from the hex values. These replace the colours in `CLAUDE.md` when #21 implements them.

## Screen behaviour to carry forward

| Screen | Typical | Empty day | First run | Above target |
|---|---|---|---|---|
| Today | Total, amount left, macros, usuals, timeline | Zero arc, usuals stay, "Nothing logged yet today" with Search and Scan | Same, with "No usuals yet" and how to pin | Orange arc with a second dashed lap, "▲ 335 kcal above target", `▲` on each macro over |
| Log | Usuals, recent, serving preview with day-after total | A few recent foods, preview available | "No results" with Create custom food and Scan; no usuals | Preview says how far above the day would be |
| Edit | Serving, time, optional tag, day-after total, Delete | "There is no entry to edit" with a way back | Same as empty | Day-after total shows the amount above |
| Week | Chart, ledger, average of completed logged days | "Nothing logged this week" | Same as empty | Striped bars, `▲`, count of days above |

Rules behind the table:

- Above target is information, not failure. It uses words and `▲` as well as colour or stripes, with no red crosses.
- A day with no entries is "Not logged", never zero, and is left out of the average. Today is left out of the average until it ends.
- Meal tags are optional. An entry is identified by name, serving and time. Existing meal types appear on the Today timeline as subtle tags.
- Delete acts at once and offers Undo. No confirmation dialog.
- Every food name carries its serving.

Captures of every state: [390 typical](screens/hybrid-typical-390.png), [390 empty](screens/hybrid-empty-390.png), [390 above](screens/hybrid-above-390.png), [320 typical](screens/hybrid-typical-320.png), [320 empty](screens/hybrid-empty-320.png), [320 above](screens/hybrid-above-320.png). Desktop: [Today](screens/hybrid-today-1280.png), [Log](screens/hybrid-log-1280.png), [Edit](screens/hybrid-edit-1280.png), [Week](screens/hybrid-week-1280.png).

## What was verified

Headless Chromium, opening the file directly:

- **320, 390 and 1280 px:** 144 single views (3 directions × 4 screens × 4 states) and 12 side-by-side views. No horizontal overflow or clipped labels, and no button under 44 px tall in the single views.
- **Interactions (hybrid):** one-tap usual, undo, delete and undo, scan to preview to add, create custom food, and the `/`, `Esc`, `1` and `z` keys. No script errors.

Not verified: real phones, Safari or Firefox, screen readers, the on-screen keyboard, or a real camera. Scan is simulated. Library and Settings are navigation targets only. Arrow-key result navigation and pinning are described here but not built into the mockup.

## Recorded decisions

The owner approved these on 2026-12-30.

| Question | Decision |
|---|---|
| Visual direction | Hybrid: Astrolabe's dark celestial look with Fieldbook's one-tap usuals. |
| Theme | Dark only is acceptable for 2.0. |
| Existing `meal_type` values | Shown as subtle optional tags on the chronological Today timeline, including values that were guessed from the clock. |
| Wordmark | Option A: the ring-and-star icon with a serif "Fitness Mage", no tagline. |

The drawings in this folder are still placeholders. Final artwork belongs to #23.
