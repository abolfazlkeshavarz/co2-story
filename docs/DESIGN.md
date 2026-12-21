# Design system

## Typography (the typographic triangle)

| Corner | Decision |
|---|---|
| **Typeface** | *Roboto Slab* (variable slab serif) for the title, headings and big numbers, and *Fira Sans* (humanist sans) for body text, controls and every chart label: both are the typefaces required by the course style guide, and Fira Sans stays legible at 12 px.  Both are self-hosted through `@fontsource-variable` (no third-party request, works offline, `font-display: swap`). |
| **Hierarchy** | Modular scale with ratio 1.25 (`--step--1` … `--step-5` in `web/src/styles/base.css`), fluid between 360 px and 1200 px with `clamp()`. One H1 (hero), H2 per chapter, H3 for figure titles. Eyebrows and takeaways use small caps-style uppercase with letter-spacing. Numbers use tabular lining figures so columns and tooltips align. |
| **Rhythm / measure** | Body 17 px / 1.62; prose capped at 64 ch (`--measure`); headings 1.04–1.12 line height with `text-wrap: balance`; paragraphs `text-wrap: pretty`. Spacing follows an 8 px grid (`--space-1` … `--space-7`). Chart text never drops below 12 px. |

## Colour

- **Paper / ink:** warm off-white `#f7f3ea` with near-black `#1b1a17` (contrast 15.9:1). Secondary text `#5c564a` (5.9:1). Accent `#b23c0b` (5.3:1), used for emphasis and links, never for the only distinction.
- **Categorical colours** are an Okabe–Ito derived set, safe for the common forms of colour-blindness. Countries and regions are also named by direct labels, legends that act as filters, or tooltips.
- **Regions** use five Okabe–Ito colours defined once as CSS custom properties (`--r-Asia` and so on) and applied through classes.
- **Sequential scales** (heatmap, map) are single-hue Oranges, with a square-root scale in the heatmap so low values do not collapse to white. Missing data is hatched, never a colour of the scale.
- **Diverging meaning** in the dumbbell chart (imports vs. exports) uses ember vs. teal and is repeated by the sign of the printed difference (+ / −).

## Layout and page structure

Header (sticky; brand + Story / Methodology / Team / Admin) → hero (context, framing, three key figures, call to action) → six chapters (lede → figure → caption with source → takeaway) → Methodology (dark band) → Team → Footer (sources, licences, version).

## Phases and phase pages

Two build modes from one source. Default (server, Docker, release bundle): `index.html` is the whole project and `phase-1.html` … `phase-4.html` are separate pages (entry `phase-page.ts`). With `VITE_SINGLE_PAGE=true` (GitHub Pages workflow) only `index.html` is built and phases render inside it under `#/phase/N` (`main.ts`). Links come from `phaseHref` / `homeHref` in `phases.ts`.

The header has a **Phases** tab: a button whose dropdown lists *Whole project* and phases 1 to 4 (light card, no dark bar). It opens on click and while the mouse rests on it, closes on Escape, outside click or moving away, and marks the open phase with `aria-current="page"` (`renderPhaseBar` in `phases.ts`). On small screens the menu spans the width. Phase pages use the same tokens as the story. Each opens with a summary and an "On this page" list generated from the page's own headings (`fillOutline` in `build.ts`: click to scroll, the section being read is highlighted), then the homepage, Section 1 and every chapter introduced up to that phase, with a "New in phase N" badge on the new ones. Chapters are numbered per view (`numberChapters` in `story.ts`): a phase shows 1, 2, 3 … with no gaps, and cross-references in the text are written `{ch:id}` and resolved to that view's numbers. The routes are hash-based (`#/phase/N`) so the site stays a static GitHub Pages deployment, and each phase page is built once, on first visit, from a separate chunk.

## SVG styling rule

All static SVG styling (stroke widths, fonts, fills of fixed categories such as regions) is done by CSS selectors in `charts.css`, never with `style` attributes. Only values computed from the data (the fill of a heatmap cell, the position of a mark) are set from JavaScript, as SVG presentation attributes. Show and hide use the `.is-hidden` class.

## Accessibility

- Skip link, landmarks (`header`, `main`, `footer`, `nav`), one heading outline, visible `:focus-visible` rings.
- Every chart has an accessible name; the line and area charts are keyboard-operable (←/→ one year, PageUp/PageDown ten years, Home/End), and the readout is mirrored in an `aria-live` status line.
- All controls are real buttons, selects or range inputs with at least 44 × 44 px hit areas.
- Units appear in every axis title ("Gt CO₂ per year", "t CO₂ per person", "international-$ (2011 prices)") and in tooltips.
- `prefers-reduced-motion` disables transitions and slows the play animation.
- The page works without colour discrimination and without hover (tap shows tooltips and they stay until the next tap).

## Mobile-first behaviour

| Concern | Approach |
|---|---|
| Layout | Single column by default; grids only above 48 rem / 60 rem. |
| Charts | Redrawn from the container width with `ResizeObserver`; fewer ticks, smaller margins, shorter titles under 560 px. |
| Dense labels | Event markers in chapter 1 stagger onto extra rows when too close and are repeated as a numbered list; direct end-labels become chips on narrow screens; long country names shorten (`UAE`, `USA`). |
| Touch | Scatter hit-testing uses a Delaunay nearest-point search with a 22 px minimum radius, so small bubbles are easy to tap; tapping selects the country. |
| Performance | Each chart's data and code run only when its section approaches the viewport; about 135 kB of JavaScript (46 kB gzip), data files 1–280 kB each. |

## Uncertainty and missing data

- Global fossil emissions carry an approximate ±5 % band (stated 1σ of the Global Carbon Project for recent decades), labelled as indicative; land-use change is drawn dashed and labelled "very uncertain".
- Missing values are `null`, never zero. The bubble chart reports how many countries are not drawn each year; the dumbbell chart reports how many lack consumption data; line gaps are real gaps.
- Extreme outliers (Kuwait's 1991 oil-well fires) are clamped to the chart edge and named below the chart rather than silently stretching the axis.
