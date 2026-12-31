import { createHash } from 'node:crypto';
import { WORD } from '../safety/unicode.js';

const DIMENSIONS = 384;
const WORDS = new RegExp(`[${WORD}]+`, 'gu');

function position(algorithm: 'md5' | 'sha256', text: string): number {
  const digest = createHash(algorithm).update(text, 'utf8').digest('hex');
  return Number(BigInt(`0x${digest}`) % BigInt(DIMENSIONS));
}

/**
 * Turns text into 384 numbers without a model: every word and pair of words adds to one place.
 * Texts that share words end up close together.
 */
export function generateEmbedding(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  let previous: string | undefined;
  let index = 0;
  for (const [word] of text.toLowerCase().matchAll(WORDS)) {
    const weight = 1 / (1 + Math.log(1 + index));
    vector[position('md5', word)] += weight;
    if (previous !== undefined) vector[position('sha256', `${previous}_${word}`)] += weight * 1.5;
    previous = word;
    index += 1;
  }
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return length > 0 ? vector.map((value) => value / length) : vector;
}
