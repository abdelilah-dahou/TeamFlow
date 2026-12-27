import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import legacyPalette from "./legacy-palette.mjs";

const SRC = join(__dirname, "..");
const css = readFileSync(join(__dirname, "carmin-tokens.css"), "utf8");
const globals = readFileSync(join(SRC, "app/globals.css"), "utf8");

/** Reads one theme's tokens, following references such as `--cm-focus: var(--cm-red-text)`. */
function theme(selector: RegExp): (name: string) => string {
  const body = css.match(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  const values = new Map([...body.matchAll(/--cm-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
  const read = (name: string): string => {
    const value = values.get(name);
    if (!value) throw new Error(`No token named ${name}`);
    const reference = value.match(/^var\(--cm-([\w-]+)\)$/);
    return reference ? read(reference[1]) : value;
  };
  return read;
}

const THEMES = { light: theme(/\.light/), dark: theme(/\.dark/) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.includes(".spec."))
  .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

describe.each(Object.entries(THEMES))("Carmin tokens, %s theme", (_name, token) => {
  const grounds = ["bg", "surface", "surface-raised", "surface-overlay"];

  it.each([
    ...["ink", "ink-muted"].flatMap((text) => grounds.map((ground) => [text, ground])),
    ...["bg", "surface", "surface-raised"].map((ground) => ["red-text", ground]),
    ...["red", "red-hover", "red-press"].map((ground) => ["on-red", ground]),
    ...["red", "success", "warning", "info"].map((tone) => [`${tone}-text`, `${tone}-soft`]),
    // Buttons filled with a status colour set their label in the ground colour.
    ...["success", "warning", "info"].map((tone) => ["bg", `${tone}-text`]),
    ["on-inverse", "inverse"],
  ])("%s reads on %s", (text, ground) => {
    expect(contrast(token(text), token(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["bg", "surface", "surface-raised"])("control borders and focus stand out on %s", (ground) => {
    expect(contrast(token("line-strong"), token(ground))).toBeGreaterThanOrEqual(3);
    expect(contrast(token("focus"), token(ground))).toBeGreaterThanOrEqual(3);
  });
});

describe("The chart is the only source of colour", () => {
  it("points every stock palette class the pages use at a chart token", () => {
    const { extend } = legacyPalette.theme;
    const scales: Record<string, Record<string, unknown>> = {
      bg: extend.backgroundColor,
      text: extend.textColor,
      placeholder: extend.placeholderColor,
      border: extend.borderColor,
      divide: extend.divideColor,
      ring: extend.ringColor,
      "ring-offset": extend.ringOffsetColor,
    };
    const used = /(?<![\w-])(bg|text|placeholder|border|divide|ring-offset|ring|from|via|to|accent|fill|stroke)-(?:[trblxy]-)?([a-z]+)-(\d{2,3})(?!\w)/g;
    const unmapped = sources.flatMap(({ file, text }) =>
      [...text.matchAll(used)]
        .filter(([, utility, hue, shade]) => {
          const scale = (scales[utility] ?? extend.colors) as Record<string, Record<string, string>>;
          return !scale[hue]?.[shade]?.includes("var(--cm-");
        })
        .map(([name]) => `${file}: ${name}`)
    );
    expect(unmapped).toEqual([]);
  });

  it("only names tokens that exist", () => {
    const names = `${globals}${JSON.stringify(legacyPalette)}`.matchAll(/var\(--cm-([\w-]+)\)/g);
    for (const [, name] of names) {
      expect(() => THEMES.light(name)).not.toThrow();
      expect(() => THEMES.dark(name)).not.toThrow();
    }
  });

  it("has no hard-coded colour or gradient in a component", () => {
    const offenders = sources.filter(({ text }) => /#[0-9a-f]{6}\b|rgba?\(|bg-gradient-to-/i.test(text));
    expect(offenders.map(({ file }) => file)).toEqual([]);
  });
});
