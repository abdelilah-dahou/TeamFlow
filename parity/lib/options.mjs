/** Reads the command line; an unknown option is an error, not something to ignore. */
export function options(known, help) {
  const found = {};
  const args = process.argv.slice(2);
  while (args.length) {
    const [name, inline] = args.shift().split('=');
    const key = name.replace(/^--/, '');
    if (!name.startsWith('--') || !(key in known)) {
      console.error(`Unknown option ${name}.\n\n${help}`);
      process.exit(2);
    }
    found[key] = known[key] === 'text' ? (inline ?? args.shift() ?? '') : true;
  }
  return found;
}

/** Prints the outcome and sets the exit code. */
export function finish(problems, fine) {
  if (problems.length) {
    console.error(`\n${problems.join('\n\n')}\n\nFAILED: ${problems.length} problem(s).`);
    process.exitCode = 1;
  } else {
    console.log(`\nOK: ${fine}`);
  }
}
