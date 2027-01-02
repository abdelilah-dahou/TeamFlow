import { createInterface, type Interface } from 'node:readline/promises';
import { Writable } from 'node:stream';

/** A reason to stop that the person at the keyboard may read. */
export class SetupError extends Error {}

/** What a command may do with the screen and the keyboard. Tests pass a fake. */
export interface Terminal {
  say(text: string): void;
  ask(question: string): Promise<string>;
  /** What is typed never appears on the screen. */
  askHidden(question: string): Promise<string>;
}

let keyboard: Interface | undefined;
let showTyping = false;

/**
 * Opened at the first question and kept until the end: while it is open the terminal does not
 * echo by itself, so nothing typed between two questions appears either.
 */
function openKeyboard(): Interface {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new SetupError('Run this command yourself in a terminal: answers from a pipe or a file are refused.');
  }
  const screen = new Writable({
    write(chunk, _encoding, done) {
      if (showTyping) process.stdout.write(chunk);
      done();
    },
  });
  // No history: the arrow keys must not bring a password back into a visible question.
  const lines = createInterface({ input: process.stdin, output: screen, terminal: true, historySize: 0 });
  lines.on('SIGINT', () => {
    process.stdout.write('\nStopped.\n');
    process.exit(130);
  });
  return lines;
}

async function read(question: string, visible: boolean): Promise<string> {
  keyboard ??= openKeyboard();
  showTyping = visible;
  if (!visible) process.stdout.write(question);
  try {
    return await keyboard.question(visible ? question : '');
  } finally {
    showTyping = false;
    if (!visible) process.stdout.write('\n');
  }
}

export const terminal: Terminal = {
  say: (text) => console.log(text),
  ask: async (question) => (await read(question, true)).trim(),
  askHidden: (question) => read(question, false),
};

export function closeTerminal(): void {
  keyboard?.close();
}

export async function confirmed({ ask }: Terminal, question: string): Promise<boolean> {
  return (await ask(`${question} Type "yes" to go on: `)).toLowerCase() === 'yes';
}
