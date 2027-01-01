import { clean } from './run.mjs';

/** Runs a command and ends it with one plain sentence when something is wrong. */
export async function main(work) {
  try {
    await work(process.argv.slice(2));
  } catch (error) {
    console.error(`\nSTOPPED: ${clean(error.message)}`);
    process.exitCode = 1;
  }
}
