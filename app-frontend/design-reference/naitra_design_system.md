---
name: "NAITRA Emergency Response"
description: "High-contrast dark emergency-response Material Design 3 system on a deep navy/charcoal (#101827) ground for rapid highway accident reporting and victim SOS on Android."
---

## Overview

NAITRA is an Android emergency-response design system engineered for high-stress, low-visibility highway environments—dense fog, nighttime glare, panicked users, and intermittent connectivity. The visual language prioritizes immediate legibility, unmistakable action hierarchy, and minimum 56dp touch targets over decorative chrome.

## Colors

The palette anchors on a deep navy / charcoal ground (`#101827`) with tonal surface tiers (`#162032`, `#1B263B`, `#24324B`) for clear card separation without glare. Semantic actions are strictly reserved:

- **Primary (`#2563EB`):** Eyewitness reporting actions, active progress, and focused controls, paired with `#FFFFFF`.
- **Emergency (`#DC2626`):** Reserved strictly for Victim SOS triggers and critical alerts, paired with `#FFFFFF`.
- **Success (`#16A34A`):** Confirmed report submission and active GPS lock indicators, paired with `#051B0D`.
- **Warning (`#F59E0B`):** Offline queue, GPS-denied fallback, and `PENDING_APPROVAL` status, paired with `#1A1000`.

```yaml
colors:
  surface: "#101827"
  on-surface: "#F8FAFC"
  on-surface-variant: "#CBD5E1"
  surface-container-low: "#162032"
  surface-container: "#1B263B"
  surface-container-high: "#24324B"
  outline: "#64748B"
  outline-variant: "#2D3B55"
  primary: "#2563EB"
  on-primary: "#FFFFFF"
  primary-container: "#002A78"
  on-primary-container: "#DBE1FF"
  emergency: "#DC2626"
  on-emergency: "#FFFFFF"
  emergency-container: "#410002"
  on-emergency-container: "#FFDAD6"
  success: "#16A34A"
  on-success: "#051B0D"
  success-container: "#0B3D1C"
  on-success-container: "#BBF7D0"
  warning: "#F59E0B"
  on-warning: "#1A1000"
  warning-container: "#3B2300"
  on-warning-container: "#FDE68A"
```

## Typography

NAITRA pairs **Space Grotesk** for stark, high-impact headings and spoken prompts with **IBM Plex Sans** for clinical, open-counter UI controls and quick-answer chips, and **JetBrains Mono** for report IDs, coordinates, and timestamps.

```yaml
typography:
  display-lg:
    fontFamily: "Space Grotesk"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Space Grotesk"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Space Grotesk"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Space Grotesk"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  title-lg:
    fontFamily: "Space Grotesk"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "IBM Plex Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0.1px
  body-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.15px
  label-lg:
    fontFamily: "IBM Plex Sans"
    fontSize: 15px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.3px
  label-sm:
    fontFamily: "IBM Plex Sans"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.5px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.3px
```

## Layout & Spacing

Mobile-first single-column Android layout (`390px` base viewport) built on an **8dp (8px) spacing grid** with minimum `56px` primary touch targets for gloved or panicked hands.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal charcoal surface layering** (`surface` -> `surface-container-low` -> `surface-container` -> `surface-container-high`) paired with crisp `1px` `outline-variant` borders. Do not use backdrop-blur, glassmorphism, or decorative glows.

## Shapes

Purposeful Material Design 3 corner radii (`6px–12px`) keep touchable controls distinct from static status banners.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Immediate, mechanical response (`100ms` state changes). Waveform bars animate only during active voice capture.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Direct, terse, unmistakable emergency copy in **English (India)** and **हिन्दी**. Never claim dispatch before operator approval; always show `PENDING_APPROVAL`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Banner** → `@components/banner.html` — `banner-info`, `banner-with-action`, `banner-dismissible`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
