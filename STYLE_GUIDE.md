# TeamFlow — Style Guide

**Version:** 3.0 (Carmin brand chart, Next.js 16, Tailwind v4)  
**Target:** Dark first with an exact light mirror, WCAG 2.1 AA accessible.

TeamFlow follows the Carmin brand chart. Its values live in one file, `frontend/src/styles/carmin-tokens.css`;
`frontend/src/app/globals.css` turns them into Tailwind names. `src/styles/carmin.spec.ts` checks contrast in both
themes and fails on a hard-coded colour.

---

## 1. Principles

1. **Red is a pointer, not a paint.** It marks the primary action, the active item and live state. If more than about
   10% of a screen is red, something else should be `ink` or `surface-raised`.
2. **One primary button per view.** The others are `secondary`, `outline` or `ghost`.
3. **Flat by default.** Hairline `line` borders; shadows only on things that float. No gradients. The only glow is the
   primary button's hover.
4. **Lucide icons only, never emoji.** Use `aria-hidden="true"` when text accompanies the icon.
5. **Sonner toasts for feedback**, never `alert()`.
6. **Visible focus.** `focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-bg`,
   skip links and ARIA landmarks. Respect `prefers-reduced-motion` with `motion-reduce:animate-none`.
7. **Sentence case** for buttons, titles, menus and tabs. Only the overline style is uppercase.

---

## 2. Colour tokens

Each token carries its dark and light value, so a class needs no `dark:` twin.

| Role | Classes |
|---|---|
| Page | `bg-bg` |
| Panels, cards, inputs | `bg-surface` |
| Hover, secondary fills, neutral badges | `bg-surface-raised` |
| Menus, modals, toasts | `bg-surface-overlay` |
| Wells, tracks, skeletons | `bg-surface-sunken` |
| Dividers and card outlines | `border-line` |
| Borders of controls | `border-line-strong` |
| Primary text / secondary text / disabled labels | `text-ink` / `text-ink-muted` / `text-ink-disabled` |
| Red fill and the text on it | `bg-red hover:bg-red-hover active:bg-red-press text-on-red` |
| Red text or icon | `text-red-text` |
| Quiet red container (selected item, danger) | `bg-red-soft border-red-line text-red-text` |
| Status | `bg-success-soft text-success-text`, and the same for `warning`, `info`, `danger` |
| Flipped ground (tooltips, inverse button) | `bg-inverse text-on-inverse` |
| Scrim behind a modal | `bg-overlay` |

Success is teal, so it never relies on hue alone next to red. Danger shares the brand red, so it always comes with an
icon and a word. Text on a solid status fill uses `text-bg`.

### Stock palette names

There are none: `bg-slate-900` or `text-indigo-600` fails `src/styles/carmin.spec.ts`, and so does a `dark:` colour pair,
since each token already carries both themes. The Django admin reads the same tokens from
`backend/static/admin/css/carmin_tokens.css`, a copy that `accounts/test_admin.py` keeps equal to the web app's file.

## 3. Roles and categories

A role is a category, not a status, so every role badge is neutral and its label tells it apart. Use `ROLE_COLORS` and
`AgentTypeBadge` from `src/lib/ui.tsx`.

---

## 4. UI Primitives (`src/components/ui/`)

### 4.1 Button (`src/components/ui/button.tsx`)

Constructed with `class-variance-authority` (CVA) and `cn`:

```tsx
import { Button } from "@/components/ui";
import { Sparkles, Trash2 } from "lucide-react";

// Primary Action
<Button variant="default" size="md" onClick={handleDispatch}>
  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
  <span>Run AI PM</span>
</Button>

// Secondary / Cancel
<Button variant="secondary" size="md" onClick={onClose}>
  Cancel
</Button>

// Danger
<Button variant="danger" size="sm" onClick={handleDelete}>
  <Trash2 className="h-3 w-3" aria-hidden="true" />
  <span>Delete</span>
</Button>

// Loading State
<Button isLoading disabled>
  Submitting...
</Button>
```

### 4.2 Badge (`src/components/ui/badge.tsx`)

```tsx
import { Badge } from "@/components/ui";

<Badge>Tech lead</Badge>
<Badge variant="red">Live</Badge>
<Badge variant="info">Queued</Badge>
<Badge variant="success">Passed gate</Badge>
<Badge variant="warning">In review</Badge>
<Badge variant="danger">High priority</Badge>
```

### 4.3 Card (`src/components/ui/card.tsx`)

```tsx
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui";

<Card>
  <CardHeader>
    <CardTitle>Autonomous Pipeline</CardTitle>
    <CardDescription>Continuous delivery to AWS ECS / Staging</CardDescription>
  </CardHeader>
  <CardContent>
    <p className="text-xs text-ink-muted">Container health: 100%</p>
  </CardContent>
  <CardFooter>
    <Button size="sm">Deploy</Button>
  </CardFooter>
</Card>
```

### 4.4 Modal Dialog (`src/components/ui/modal.tsx`)

Accessible dialog with backdrop, escape key support, scroll lock, and Lucide close icon:

```tsx
import { Modal, Button } from "@/components/ui";

<Modal
  isOpen={isOpen}
  onClose={() => setIsOpen(false)}
  title="Ingest Codebase into pgvector"
  description="Ground multi-agent decisions in repository architecture"
  maxWidth="lg"
>
  <div className="space-y-4">
    <p className="text-xs text-ink-muted">Select documents to ingest...</p>
    <div className="flex justify-end gap-2 pt-4">
      <Button variant="secondary" onClick={() => setIsOpen(false)}>Cancel</Button>
      <Button variant="default" onClick={handleConfirm}>Ingest Knowledge</Button>
    </div>
  </div>
</Modal>
```

### 4.5 StatCard (`src/components/ui/stat-card.tsx`)

Memoized KPI metric card with icon container and trend tag; the value is set in JetBrains Mono:

```tsx
import { StatCard } from "@/components/ui";
import { Rocket } from "lucide-react";

<StatCard
  label="Deployments"
  value={42}
  subtitle="Staging & Prod"
  trend="+12%"
  icon={Rocket}
/>
```

### 4.6 Avatar (`src/components/ui/avatar.tsx`)

Neutral initials (`surface-raised`, `line-strong` border), with live status indicator dot:

```tsx
import { Avatar } from "@/components/ui";

<Avatar
  name="Marcus Aurelius"
  email="ceo@teamflow.dev"
  size={36}
  showStatus={true}
  status="active"
/>
```

---

## 5. Type, radius and elevation

- **Families**: Archivo (`font-display`) for headings, Instrument Sans (`font-sans`) for everything else, JetBrains Mono
  (`font-mono`) for code and figures. `h1` to `h4` use Archivo automatically.
- **Sizes** (Tailwind's names, the chart's values):

| Class | Size / line | Chart style |
|---|---|---|
| `type-overline` | 11 / 16, bold, 0.12em, uppercase | overline: section titles only |
| `type-numeric` | 28 / 32, JetBrains Mono 500, tabular | large figures |
| `text-caption` | 12 / 16 | caption |
| `text-xs` | 13 / 20 | body-sm, label |
| `text-sm` | 15 / 22 | body |
| `text-base` | 17 / 26 | body-lg |
| `text-lg` | 18 / 24 | h4 |
| `text-xl` | 22 / 28 | h3 |
| `text-2xl` | 28 / 34 | h2, numeric |
| `text-3xl` | 36 / 40 | h1 |
| `text-4xl`, `text-6xl` | 48 / 52, 64 / 64 | display |

- **Radius**: `rounded-sm` (4px) for badges, `rounded-control` (6px) for buttons and inputs, `rounded-card` (10px) for
  cards, `rounded-modal` (16px) for modals, `rounded-full` for avatars, dots and switches.
- **Elevation**: `shadow-float` for menus, tooltips and toasts, `shadow-modal` for modals, `hover:shadow-red` for the primary
  button only.
- **Logo**: the `Wordmark` component (`src/components/Wordmark.tsx`), or `BrandMark` alone where the name is nearby.
