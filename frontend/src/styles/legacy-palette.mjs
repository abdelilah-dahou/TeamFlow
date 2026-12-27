/**
 * Points Tailwind's stock palette at the Carmin tokens.
 *
 * Most pages were written with stock names (`bg-white dark:bg-slate-900`, `text-indigo-600`). Each of
 * those names resolves to the Carmin token that plays the same role, so every page follows the chart
 * and both themes without a per-page override. New code uses the token names instead
 * (`bg-surface`, `text-ink`, `bg-red`): see STYLE_GUIDE.md.
 */
const t = (name) => `var(--cm-${name})`;
/** The chart borders a status container with 35% of its text colour. */
const tint = (name) => `color-mix(in srgb, ${t(name)} 35%, transparent)`;

/** [shades, value] pairs to { shade: value }. */
const shades = (...pairs) =>
  Object.fromEntries(pairs.flatMap(([keys, value]) => keys.map((key) => [key, value])));

const SOFT = [50, 100, 900, 950];
const SOLID = [200, 300, 400, 500, 600, 700, 800];
const ALL = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const PALE_OR_DEEP = [50, 100, 200, 300, 700, 800, 900, 950];

/** Hues by the role they play. The chart has five tones; anything else is neutral. */
const TONES = {
  brand: ["indigo"],
  danger: ["red", "rose"],
  success: ["emerald", "green", "teal", "lime"],
  warning: ["amber", "orange", "yellow"],
  info: ["sky", "blue", "cyan"],
  neutral: ["purple", "violet", "pink", "fuchsia"],
};

const status = (name) => ({
  background: shades([SOFT, t(`${name}-soft`)], [SOLID, t(`${name}-text`)]),
  text: shades([ALL, t(`${name}-text`)]),
  border: shades([PALE_OR_DEEP, tint(`${name}-text`)], [[400, 500, 600], t(`${name}-text`)]),
});

const red = {
  background: shades(
    [SOFT, t("red-soft")],
    [[200, 300, 800], t("red-line")],
    [[400, 600], t("red")],
    [[500], t("red-hover")],
    [[700], t("red-press")],
  ),
  text: shades([ALL, t("red-text")]),
  border: shades([PALE_OR_DEEP, t("red-line")], [[400, 500, 600], t("red-text")]),
};

const ROLES = {
  brand: red,
  danger: red,
  success: status("success"),
  warning: status("warning"),
  info: status("info"),
  neutral: {
    background: shades([SOFT, t("surface-raised")], [SOLID, t("ink-muted")]),
    text: shades([ALL, t("ink-muted")]),
    border: shades([PALE_OR_DEEP, t("line")], [[400, 500, 600], t("line-strong")]),
  },
};

const GREYS = ["slate", "gray", "zinc", "neutral", "stone"];
const grey = {
  background: shades(
    [[50, 950], t("bg")],
    [[100, 800], t("surface-raised")],
    [[200], t("surface-sunken")],
    [[900], t("surface")],
    [[700], t("surface-overlay")],
    [[300, 400, 500, 600], t("line-strong")],
  ),
  text: shades([[400, 500, 600], t("ink-muted")], [[50, 100, 200, 300, 700, 800, 900, 950], t("ink")]),
  border: shades(
    [[50, 100, 200, 800, 900, 950], t("line")],
    [[300, 600, 700], t("line-strong")],
    [[400, 500], t("ink-muted")],
  ),
};

const collect = (part) =>
  Object.fromEntries([
    ...GREYS.map((hue) => [hue, grey[part]]),
    ...Object.entries(TONES).flatMap(([role, hues]) => hues.map((hue) => [hue, ROLES[role][part]])),
  ]);

const background = collect("background");
const text = collect("text");
const border = collect("border");
const focus = Object.fromEntries(
  [...GREYS, ...Object.values(TONES).flat()].map((hue) => [
    hue,
    GREYS.includes(hue) ? border[hue] : shades([ALL, t("focus")]),
  ]),
);

const config = {
  theme: {
    extend: {
      // Gradient stops, accent-*, fill-* and stroke-* read `colors`.
      colors: background,
      backgroundColor: { ...background, white: t("surface") },
      textColor: text,
      placeholderColor: text,
      borderColor: border,
      divideColor: border,
      ringColor: focus,
      ringOffsetColor: { ...background, white: t("bg") },
    },
  },
};

export default config;
