---
version: alpha
name: EstateScope Local Design System (DADS v2.18.5)
description: EstateScope v2 Hybrid Daily-Feed Local Design System inheriting Japan's Digital Agency Design System (DADS beta v2.18.5 / WCAG 2.2 AA).
colors:
  primary: "#00428c"
  on-primary: "#ffffff"
  primary-hover: "#00316a"
  primary-active: "#00234b"
  primary-soft: "#f0f9ff"
  primary-container: "#dcf0ff"
  secondary: "#0055ad"
  owner: "#5109ad"
  on-owner: "#ffffff"
  owner-soft: "#f1eafa"
  owner-outline: "#6f23d0"
  surface: "#ffffff"
  surface-canvas: "#f2f2f2"
  surface-subtle: "#e6e6e6"
  surface-dark: "#1a1a1a"
  ink: "#1a1a1a"
  ink-secondary: "#4d4d4d"
  ink-muted: "#666666"
  on-dark: "#ffffff"
  outline: "#949494"
  outline-canvas: "#7f7f7f"
  outline-strong: "#4d4d4d"
  outline-brand: "#0066be"
  success: "#115a36"
  success-soft: "#e6f5ec"
  success-outline: "#1d8b56"
  warning: "#8b3200"
  warning-soft: "#fbf5e0"
  warning-outline: "#927200"
  danger: "#a90000"
  danger-soft: "#fdeeee"
  danger-outline: "#ce0000"
  info: "#1a1a1a"
  info-soft: "#f2f2f2"
  info-outline: "#767676"
  focus-outline: "#000000"
  focus-ring: "#ffd43d"
  link: "#00118f"
  link-visited: "#5109ad"
typography:
  heading-lg:
    fontFamily: Noto Sans JP
    fontSize: 28px
    fontWeight: "700"
    lineHeight: 42px
    letterSpacing: 0.01em
  heading-md:
    fontFamily: Noto Sans JP
    fontSize: 20px
    fontWeight: "700"
    lineHeight: 30px
    letterSpacing: 0.02em
  title-md:
    fontFamily: Noto Sans JP
    fontSize: 18px
    fontWeight: "700"
    lineHeight: 28px
  body-md:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: "400"
    lineHeight: 27px
  label-md:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: "700"
    lineHeight: 24px
  dense-md:
    fontFamily: Noto Sans JP
    fontSize: 14px
    fontWeight: "400"
    lineHeight: 18px
  oneline-md:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: "700"
    lineHeight: 16px
  mono-num:
    fontFamily: Noto Sans Mono
    fontSize: 14px
    fontWeight: "400"
    lineHeight: 21px
    fontFeature: "'tnum' 1"
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
rounded:
  sm: 4px
  md: 8px
  lg: 12px
  pill: 9999px
motion:
  fast:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  standard:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.oneline-md}"
    rounded: "{rounded.md}"
    padding: 12px
    height: 48px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-primary-active:
    backgroundColor: "{colors.primary-active}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.secondary}"
    typography: "{typography.oneline-md}"
    rounded: "{rounded.md}"
    padding: 12px
    height: 48px
  button-owner:
    backgroundColor: "{colors.owner}"
    textColor: "{colors.on-owner}"
    typography: "{typography.oneline-md}"
    rounded: "{rounded.md}"
    padding: 12px
    height: 48px
  badge-owner:
    backgroundColor: "{colors.owner-soft}"
    textColor: "{colors.owner}"
    rounded: "{rounded.pill}"
    padding: 4px
  card-surface:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: 16px
  badge-pass:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    rounded: "{rounded.pill}"
    padding: 4px
  badge-warn:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    rounded: "{rounded.pill}"
    padding: 4px
  badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    rounded: "{rounded.pill}"
    padding: 4px
  banner-info:
    backgroundColor: "{colors.info-soft}"
    textColor: "{colors.info}"
    rounded: "{rounded.md}"
    padding: 12px
  header-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.on-dark}"
    height: 56px
  chip-selected:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.primary}"
    rounded: "{rounded.pill}"
    padding: 8px
  row-highlight:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.ink}"
    padding: 8px
  chip-neutral:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: 4px
  table-dense-cell:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.dense-md}"
    padding: 8px
  caption-muted:
    backgroundColor: "{colors.surface-canvas}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.dense-md}"
  focus-state:
    backgroundColor: "{colors.focus-ring}"
    textColor: "{colors.focus-outline}"
  link-inline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link}"
  link-inline-visited:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link-visited}"
  border-strong-ref:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.outline-strong}"
  border-default-ref:
    backgroundColor: "{colors.outline}"
    textColor: "{colors.focus-outline}"
  border-canvas-ref:
    backgroundColor: "{colors.outline-canvas}"
    textColor: "{colors.focus-outline}"
  border-brand-ref:
    backgroundColor: "{colors.outline-brand}"
    textColor: "{colors.on-primary}"
  border-owner-ref:
    backgroundColor: "{colors.owner-outline}"
    textColor: "{colors.on-owner}"
  border-success-ref:
    backgroundColor: "{colors.success-outline}"
    textColor: "{colors.focus-outline}"
  border-warning-ref:
    backgroundColor: "{colors.warning-outline}"
    textColor: "{colors.on-primary}"
  border-danger-ref:
    backgroundColor: "{colors.danger-outline}"
    textColor: "{colors.on-primary}"
  border-info-ref:
    backgroundColor: "{colors.info-outline}"
    textColor: "{colors.on-primary}"
---

## Overview

EstateScope is a Japanese real estate investment daily-feed and decision-making workspace built as a **Local Design System inheriting Japan's Digital Agency Design System (DADS beta v2.18.5 / `@digital-go-jp/design-tokens@2.1.0` / `@digital-go-jp/tailwind-theme-plugin@2.0.0`)**.

It combines DADS's strict government-grade accessibility skeleton (WCAG 2.2 AA / JIS X 8341-3:2016) with EstateScope v2's Hybrid Daily-Feed architecture (Public/Member vs Owner workspaces across 8 screens and 3 roles: Guest, Member, Owner; TechFeed-style channel curation, morning briefings, 4-state Superhuman-style triage, 4-property comparison board, and market scatter plots).

Authoritative references:
- Machine-readable token SSOT: `design_system/estatescope_dads_tokens.json`
- CSS / Tailwind v4 theme: `design_system/estatescope_dads_theme.css`
- External UI specification (8 screens / 3 roles): `docs/external_design/estatescope_v2_hybrid_ui_external_design.md`
- Google Stitch v2 project (synced canonical prototype): `https://stitch.google.com/projects/16852926640442223814`
- Legacy Figma wireframe reference: `5mz0A5nzt3RctsNkGUNYeJ`

## Colors

All colors derive directly from official DADS v2.18.5 primitives so every text pairing achieves **>= 4.5:1** contrast and every non-text border/divider achieves **>= 3.0:1** contrast.

- **Primary — EstateScope Local Key Color (`#00428c`, DADS `light-blue-1000`, 10.22:1 on white):** Public and Member actions—active navigation, preset saving, primary CTAs, and login controls. Hover `#00316a` (`light-blue-1100`), Active `#00234b` (`light-blue-1200`), Secondary `#0055ad` (`light-blue-900`), Soft tint `#f0f9ff` (`light-blue-50`), Container `#dcf0ff` (`light-blue-100`), Border `#0066be` (`light-blue-800`).
- **Owner Accent (`#5109ad`, DADS `purple-900`, 10.67:1 on white):** Owner-exclusive investment execution controls—financing CF analysis, 30:35:35 tax stress test, target bid reverse-calculation, comparison board submission, and `OWNER` role badges. Soft tint `#f1eafa` (`purple-50`), Border `#6f23d0` (`purple-700`).
- **Neutrals (DADS `solid-gray` scale):** Primary text `#1a1a1a` (`solid-gray-900`, 17.40:1), secondary `#4d4d4d` (`solid-gray-700`, 8.45:1), muted `#666666` (`solid-gray-600`, 5.74:1 — safely above DADS `solid-gray-536` floor), canvas `#f2f2f2` (`solid-gray-50`), card surface `#ffffff`, subtle fill `#e6e6e6` (`solid-gray-100`).
- **Borders (>= 3.0:1 Non-Text Contrast — Replaces Faint Grays):** Default border on white is `#949494` (`solid-gray-420`, 3.03:1). Card and pane borders on `#f2f2f2` canvas use `#7f7f7f` (`solid-gray-500`, 3.55:1). Strong divider/input border uses `#4d4d4d` (`solid-gray-700`).
- **Semantic Colors (DADS Hue Invariants):**
  - **Success / P10 Undervalued (`#115a36` on `#e6f5ec`, border `#1d8b56`):** P10 discount badges (`P10 -18.4%`), positive strengths (`買い材料`), and `検討中` triage actions.
  - **Warning / Bid-Conditional (`#8b3200` on `#fbf5e0`, border `#927200`):** Price-drop alerts (`値下げ -200万`), `指値準合格` verdicts, caution points, and `値下げ待ち` actions.
  - **Danger / Anomaly Isolated (`#a90000` on `#fdeeee`, border `#ce0000`):** AI landmine hypotheses (`AI地雷仮説`), negative worst-case stress cash flow, and quarantined outlier items (`異常値隔離`).
  - **Info Banner (DADS v2.18.4):** `#1a1a1a` text on `#f2f2f2` fill with `#767676` (`solid-gray-536`) border and icon.
- **Immutable DADS Focus Indicator:** Black `#000000` outer outline + Yellow-300 `#ffd43d` ring. **Never alter focus colors.**
- **Links:** `#00118f` (`blue-1000`) default and `#5109ad` (`purple-900`) visited, always paired with underline decoration.

## Typography

- **Primary Font Family:** `Noto Sans JP` (`400 Regular` and `700 Bold` per DADS v2.18.5).
- **Numeric / Code Font Family:** `Noto Sans Mono` with mandatory `font-variant-numeric: tabular-nums` (`.es-numeric`) on every price (`2,480万`), yield (`11.8%`), P10 discount (`-18.4%`), DSCR, and monthly cash flow (`+7.8万/月`) so numbers align cleanly across feed rows and 4-column comparison tables.
- **DADS Baseline & Dense Scale:** Standard body text and form labels use **`16px` (`1rem`) minimum** with `>= 1.5` line height (`1.7` standard). High-density comparison tables and feed metadata use DADS-endorsed **`Dense` (`14px`, line-height `1.3`)**. Buttons, tabs, and single-line badges use **`Oneline` (`16px` / `14px`, line-height `1.0`)**.

## Layout

- **Desktop (`1440×900`) — Daily Feed Home (`01`, `02`):** 3-pane workspace with fixed left sidebar (`240px`), flexible center daily feed (`~780px`), and fixed right detail/second-opinion pane (`420px`).
- **Desktop (`1440×900`) — Dedicated Workspaces (`05`, `06`, `08`):** Left sidebar (`240px`) + full-width main area (`1200px`) for Market Scatter Analysis (`05`), 4-Property Comparison Board (`06`), and Condition Presets / Financing / Admin Settings (`08`).
- **Mobile (`390×884`) (`03`, `04`, `07`):** Sticky app bar, horizontal scrollable channel chips, compact 1-line briefing banner, vertical day-grouped feed cards, bottom sheet preview, and fixed bottom navigation (`>= 56px` height).
- **Interactive Target Size (DADS Mandatory):** Every clickable/tappable button, tab, chip, checkbox, and triage action must be at least **`44×44 CSS px`**.
- **Spacing Scale:** `4px` base grid (`4px`, `8px`, `16px`, `24px`, `32px`).

## Elevation & Depth

- Separate panes and cards with crisp `1px` borders (`#7f7f7f` on `#f2f2f2` canvas, `#949494` on `#ffffff` surface) guaranteeing `>= 3.0:1` non-text contrast.
- Never rely on drop shadow alone without a `>= 3.0:1` border (DADS elevation invariant). Reserve subtle elevation only for modals, bottom sheets, and scatter-plot tooltips, always paired with a visible border.
- Support `@media (forced-colors: active)` so borders and focus rings remain clear in Windows High Contrast mode.

## Shapes

- Dense tags and table controls: `4px` (`sm`).
- Primary buttons, inputs, feed cards, and panels: `8px` (`md`, DADS standard).
- Modal dialogs and prominent sheets: `12px` (`lg`).
- Status badges, P10 score pills, Split Inbox tabs, and mobile channel chips: `9999px` (`pill`).

## Motion & Micro-interaction

- Functional, understated transitions only (`120ms` hover/selection, `200ms` tab or right-pane swap).
- Respect `prefers-reduced-motion: reduce`; never use decorative bounce animations or marketing parallax.

## Voice & Content Strategy

- Write all UI labels, tabs, KPI titles, and button text in crisp, concise Japanese.
- **DADS Color-Vision Diversity Prefixes (Mandatory on all forms):**
  - Required field badge prefix: **`※`** (U+203B, e.g., `※必須`)
  - Error message text prefix: **`＊`** (U+FF0A, e.g., `＊数値を入力してください`)
- Use one consistent term per concept across every screen:
  - Triage states (strictly 4 total): `未確認`, `検討中`, `値下げ待ち`, `見送り`
  - Public saved state: `お気に入り`
  - Condition channel: `マイ条件プリセット`
  - Outlier quarantine: `異常値隔離`
  - Undervaluation metric: `P10割安度`
  - Separated admin entry: `設定 > システム・管理者`
- Normalize property titles into factual, broker-hype-free headlines (e.g., `足立区西新井・築32年木造戸建（再建築可）`).

## Components

- **Hybrid Sidebar (`240px`):** Two-tier left navigation. Top: workspace switcher. Middle: `マイ条件プリセット` (with unread counts) + official channels. Bottom (Owner only): triage boxes + separated `設定 > システム・管理者`. All items `>= 44px` height with icon + visible text label.
- **Daily Briefing Card:** Collapsible top summary strip bordered with `#7f7f7f` (`3.55:1`) displaying today's counts (new listings, price drops, top P10 picks, yesterday's delistings/answer-checks).
- **Split Inbox Tab Bar:** Pill tabs (`>= 44px` tap height) separating priority lanes (`未確認`, `値下げ速報`, `指値準合格`, `異常値隔離` for Owner; `すべて`, `新着`, `値下げ速報` for Guest/Member).
- **Property Feed Row / Card:** Bordered (`>= 3:1`) high-density row with P10 badge (color + numeric + state label), factual title, `tabular-nums` price/yield/area metadata, price-drop badge, multi-portal deduplication badge (`3媒体統合・最安`), and either `☆ お気に入り` (Public/Member) or 3-way `>= 44px` triage buttons `検討中 / 値下げ待ち / 見送り` (Owner).
- **Right Detail Pane (`420px`):** Always-synced preview with key metrics, price history, two-column AI summary (`買い材料` vs `注意点` / `AI地雷仮説` with distinct icons + labels), plus Owner-only financing/30:35:35 tax stress test, broker memo, and `＋ 比較・決裁ボードへ送る` button (`#5109ad`).
- **4-Property Comparison Board (`06`):** DADS-endorsed `Dense` data table (`14px/130%`), zero merged cells, `tabular-nums` alignment, border contrast `>= 3:1` even on striped rows, and `#00428c` / `#5109ad` primary CTAs for bank export (PDF/Excel).
- **Forms & Condition Presets (`07`, `08`):** `16px` labels, `※必須` and `＊エラー` prefixes, radio buttons preferred when options <= 5, and immutable Black + Yellow-300 `#ffd43d` focus rings.
- **Market Scatter Plot (`05`):** 4 bordered KPI cards (`>= 3:1` border) and scatter plot distinguishing series by **both color and marker shape** (circle / triangle / square / diamond) for color-vision accessibility.

## Do's and Don'ts

- **Do** preserve Guest/Member vs Owner isolation strictly (never expose triage buttons, `異常値隔離`, financing CF, 30:35:35 tax simulation, broker memos, comparison board, or admin settings on Public/Member screens).
- **Do** keep text contrast `>= 4.5:1`, border/divider contrast `>= 3.0:1`, and tap targets `>= 44×44 CSS px` across all 8 screens.
- **Do** pair every icon with a visible text label, every link color with an underline, required fields with `※`, and error messages with `＊`.
- **Do** separate `設定 > システム・管理者` from the main investment navigation bar and keep triage states strictly to 4 (`未確認`, `検討中`, `値下げ待ち`, `見送り`).
- **Don't** use faint `#E2E8F0` / `#CBD5E1` / `#D1D5DB` borders on white/light backgrounds or shadow-only cards.
- **Don't** alter the DADS Black (`#000000`) + Yellow-300 (`#ffd43d`) focus indicator or swap semantic colors (`success` / `warning` / `danger`).
- **Don't** merge cells in comparison data tables, drop `tabular-nums` on financial figures, or use neon/gradient decorations outside this DADS-inherited palette.
