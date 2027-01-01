/** Makes text from outside (model output, build logs) safe to put inside a ticket comment. */

// Format characters, variation selectors and fillers: they hide text or split words.
const INVISIBLE =
  /\p{Cf}|[\u{E0100}-\u{E01EF}]|\u034F|\u115F|\u1160|\u17B4|\u17B5|\u180E|\u3164|\uFFA0/gu;
const CARD_MARKER = /json:(?:teamflow|generative)-/giu;

export function stripInvisibleUnicode(text: string): string {
  return text.replace(INVISIBLE, '');
}

/** Removes the markers that would turn a code block into a TeamFlow card. */
export function stripCardMarkers(text: string): string {
  let current = stripInvisibleUnicode(text);
  // Removing one marker can join the text around it into another one.
  for (let before = ''; before !== current; ) {
    before = current;
    current = current.replace(CARD_MARKER, '');
  }
  return current;
}

/** The same, and the text can no longer close or open a code block. */
export function neutralizeUntrustedMarkdown(text: string | null | undefined): string {
  // Invisible characters first: they could hide a run of backticks.
  const visible = stripCardMarkers(text ?? '');
  return visible.replace(/`{3,}/g, (run) => "'".repeat(run.length));
}

/** PostgreSQL refuses this character in a text. */
export const withoutNul = (text: string) => text.replaceAll('\0', '');

/** The first characters, counted as people do: an emoji is one, and is never cut in two. */
export const cut = (text: string, count: number) => Array.from(text).slice(0, count).join('');
