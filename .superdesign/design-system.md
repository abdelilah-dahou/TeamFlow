# TeamFlow Design System

## Product character

TeamFlow is a dark, high-signal control room for a virtual technology company. It should feel calm under pressure, concise, and operationally trustworthy. Pulse is its personal execution layer: it helps a teammate turn the shared plan into a focused working day.

## Brand and typography

- Use the `Wordmark` component: the Carmin red square, turned 45 degrees, and "TeamFlow" in Archivo. Do not invent or substitute a logo.
- Archivo for headings, Instrument Sans for everything else, JetBrains Mono for code and figures. No other font families.
- Titles are tight, bold, and readable. Supporting labels are small, semibold, and often uppercase with restrained tracking.

## Palette

- The Carmin brand chart, through its token classes (`STYLE_GUIDE.md`). Page: `bg-bg`. Panels and cards: `bg-surface` with `border-line`.
- Red marks the primary action, the active item and live state, and stays under about 10% of a screen.
- Healthy: `success-text` (teal). Attention: `warning-text`. Information: `info-text`. Failed or destructive: `danger-text`, always with an icon and a word. Roles and categories are neutral.
- Primary copy `text-ink`; secondary copy and metadata `text-ink-muted`.

## Layout and components

- Desktop workspace uses the existing persistent 256px sidebar and 64px sticky top bar. New pages sit in the established content viewport.
- Use a responsive content width around `max-w-7xl`, 24px on desktop, and a predictable 16/24px spacing rhythm.
- Cards use 10px corners and a `line` border, and are flat. No gradients, floating glass effects, or decorative noise.
- Primary controls are compact red buttons, one per view; secondary controls are neutral. Icons come from Lucide and accompany meaningful actions.
- Tables and lists need visible headings, status badges, whitespace, hover states, empty states, and loading/error states.

## Pulse signature: the focus rail

Pulse adds one distinctive but native pattern: a vertical day-focus rail. Morning, afternoon, and evening appear as clear consecutive segments with a single active marker, task count, and completion state. On mobile it becomes a horizontal segmented control. It should read as an actionable schedule, not a decorative timeline.

## Accessibility and motion

- Preserve keyboard focus visibility, semantic controls, descriptive icon labels, and at least WCAG AA contrast.
- Motion is limited to short opacity/position transitions and status pulses already used in TeamFlow. Respect `prefers-reduced-motion`.
- Do not convey task state through color alone; pair color with copy, iconography, or a badge.
