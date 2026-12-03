---
name: bistro-ui-ux-audit
description: >-
  Cozy Isometric 3D Tycoon UI/UX audit & decluttering rubric for `bistro-3d`.
  Activate when reviewing, decluttering, redesigning, or polishing HUD bars,
  world-space overlays, Build Mode docks, tooltips, drawers, or mobile/desktop
  touch ergonomics in `bistro-3d/src/hud/` and `bistro-3d/src/engine/WorldOverlayManager.ts`.
---

# Bistro 3D Game UI/UX Audit & Decluttering Skill

A cozy isometric restaurant tycoon should let the **living 3D restaurant occupy >= 75–85% of the viewport** at rest. Every HUD widget must earn its pixel budget.

## 1. Visual Clutter & Viewport Budget (Play Mode)
- **80% Canvas Rule**: In active Play Mode (no drawer open), top + bottom HUD chrome must stay perimeter-anchored, compact, and never float disconnected boxes over the dining hall or kitchen.
- **No Unnecessary Boxes / Borders**: World-space indicators (eating, dirty, carrying, cooking, revenue bursts) should render as borderless icons or bold shadowed text with smooth fade/motion — never boxed cards/pills covering 3D characters or furniture.
- **Zero Duplicate Signals**: Never show the same metric or status simultaneously in 2+ places (e.g. a floating 3D card AND a bottom bar AND a top toast saying the exact same thing).
- **One Focal Point per Action**: Selecting a table should reveal one compact contextual action bar, never stacking competing modals or redundant status chips.

## 2. Information Hierarchy & Typography
- **Glanceable Primary Telemetry (Top-Left / Top-Right)**:
  - Tier 1 (always visible): Balance (`VNĐ`), Star Rating, Open/Close status, Cycle/Time clock.
  - Tier 2 (collapsed or icon-only badge): Level XP progress, Ambience score, Rush Hour, FPS, Audio/Settings, Theme toggle.
- **Tabular Numbers & Short Labels**: Use `.font-num` (`tabular-nums`) for all live counters; shorten verbose Vietnamese sentences inside buttons/pills to 1–3 crisp words (move explanatory tips to hover tooltips or `?` info popovers).
- **No Wall-of-Text Panels**: Inside drawers (`Thực Đơn`, `Kho & Chợ`, `Đội Ngũ`, `Kế Toán`, `Nhiệm Vụ`), prefer visual tags, progress bars, and compact 2-line rows over multi-sentence paragraphs.

## 3. Build Mode Ergonomics & Cognitive Load
- **Unobstructed 3D Placement Area**: Keep the bottom catalog dock as low-profile as possible; collapse secondary checklists (e.g. `Điều kiện Mở cửa` Readiness panel) into a compact pill that expands on click/hover when `READY`, only auto-expanding when there is an actual blocking error.
- **Clear Mode Affordance**: Always make the active placement tool obvious (Center Tile vs Edge Wall vs Wallpaper), with a 1-click Cancel / Clear Selection button and concise keybind hints (`R`, `X`, `Esc`) that do not clutter the canvas.
- **Consistent Card Density**: Catalog cards should show at most 3 data points at rest (3D thumbnail, short name, price + stock count). Put secondary specs (`Ambience`, `slot`, `aura`, resale value) inside the hover/long-press tooltip.

## 4. Interaction, Accessibility & Responsive Touch Targets
- **Touch & Click Targets**: Primary buttons should be `>= 36px` tall on desktop and `>= 44px` on touch devices, with clear `:hover`, `:active`, and `:disabled` visual states (never leave a disabled button looking clickable or failing silently).
- **Contrast & Legibility**: Maintain `>= 4.5:1` text contrast across BOTH themes (`theme-brass` light parchment and `theme-izakaya` dark slate) and add crisp `text-shadow` / `drop-shadow` on any overlay directly over the 3D WebGL scene.
- **Overlap & Z-Index Hygiene**: Verify at both desktop (`1280×720`) and compact/mobile (`768×1024` / `390×844`) viewports that:
  - Top bar never overlaps the right-side Build Readiness card or Drawer close button.
  - Hover tooltips stay clamped inside viewport bounds and never clip inside `overflow-x-auto` containers.
  - Bottom hotbar / build dock never covers keyboard shortcuts (`1-6`, `B`, `Esc`) or safe-area insets.

## 5. Audit Execution Checklist
When auditing `bistro-3d`:
1. Inspect **Play Mode** (idle + active orders + table selected): check top bar density, bottom hotbar height, world icons/FX clarity, and corner shortcut text overlap.
2. Inspect **Build Mode** (default tab + `Vách & Sàn` + hover tooltip): check how much of the 3D grid is occluded by the bottom dock and right-hand Readiness card.
3. Inspect **Key Drawers** (`Kho & Chợ`, `Thực Đơn`, `Đội Ngũ`, `Kế Toán`): check scroll depth, header clutter, dense text blocks, and dark/light theme readability.
4. Classify findings into **P0 (Che màn hình / Chồng chéo / Khó thao tác)**, **P1 (Rối mắt / Quá nhiều box & chữ thừa)**, and **P2 (Polish & Responsive)** with exact file paths before editing.
