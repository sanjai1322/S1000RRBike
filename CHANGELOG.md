# BMW M 1000 RR - Final Polish & Restructure

This document outlines the final set of architectural, layout, and visual changes made to complete the professional restructure of the experience.

## 1. Layout & Typography Overhaul
- **Removed "Slide Deck" Elements**: The chapter rail and side scroll indicators were completely deleted. Eyebrow texts (e.g., `01 — INTRO`) and the coloured 'SCROLL' affordance were removed to break the repetitive template feel.
- **Unique Chapter Silhouettes**:
  - *Intro*: Oversized wordmark bleeding off the left edge.
  - *Specifications*: Horizontal spec strip anchored to the bottom.
  - *Design*: Small display copy top-left, subtle pull-quote bottom-centre.
  - *Technology*: Small floating labels with thin connecting lines.
  - *Performance*: Full-bleed moment with a single oversized statement centred in the frame.
  - *Final*: Wordmark aligned to the bottom-right with a clean, minimal footer containing the legal disclaimer.
- **Masking Animations**: Integrated `data-reveal="line"` masking animations for all major headlines across the sections.

## 2. Dynamic Paint System (GSAP Tweening)
- Replaced the previous instant material swapping with a smooth, native GSAP tween inside `Bike.tsx`.
- Material properties (`color`, `roughness`, `metalness`, and `clearcoat`) now elegantly transition over a 1-second duration when a new finish is selected, utilizing the lightweight `sceneStore`.

## 3. Chapter 06 (Interactive) Redesign
- **Floating Controls**: Moved the controls from the right edge to a neat, minimal panel on the bottom-left.
- **Minimal Swatches**: Removed all colour dots and gradient films from the finish selector to abide by the "no colour dots" rule, presenting them as a sleek list of text labels.
- **Orbit Mode Crosshair**: When the user enters interactive orbit mode, the native cursor is hidden over the canvas and replaced by a fixed `+` crosshair in the centre of the screen to invite drag interaction.
- **Export Frame**: Added a working "Export frame" button that securely captures a high-quality `toDataURL` screenshot straight from the WebGL canvas and triggers a direct download.

## 4. Visual Adjustments & Emissive Boost
- **Instrument Cluster Glow**: The instrument cluster emissive intensity was bumped to `3.5` with the tint adjusted to `#d9ebff`, perfectly pushing the glow just over the bloom threshold.
- **Contrast Verified**: Clean directional gradients retain their readability across all chapters at narrow, wide, and standard viewports.
