/** Characters Python shows by their number: controls, invisible ones and spaces other than the usual one. */
const HIDDEN = /[\p{C}\p{Z}]/u;
const SHORT: Record<string, string> = { '\\': '\\\\', '\n': '\\n', '\r': '\\r', '\t': '\\t' };

function shown(char: string, quote: string): string {
  if (char === quote) return `\\${char}`;
  if (SHORT[char]) return SHORT[char];
  if (char === ' ' || !HIDDEN.test(char)) return char;
  const code = char.codePointAt(0)!;
  const [mark, length] = code <= 0xff ? ['x', 2] : code <= 0xffff ? ['u', 4] : (['U', 8] as const);
  return `\\${mark}${code.toString(16).padStart(length as number, '0')}`;
}

function textRepr(text: string): string {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'";
  return quote + Array.from(text, (char) => shown(char, quote)).join('') + quote;
}

/** A list of texts the way Python prints it. The agents' prompts have always contained this form. */
export const listRepr = (texts: readonly string[]) => `[${texts.map(textRepr).join(', ')}]`;
