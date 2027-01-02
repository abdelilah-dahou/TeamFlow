// The owner types the Gemini key once. It never appears on the screen and is saved only on this computer.
// Start it with a double click on owner-gemini-key.cmd.
import { exists, saveSettings, Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { prompt } from './lib/prompt.mjs';

await main(async (args) => {
  if (args.length) throw new Stop('Do not write the key behind the command. Start it without anything; it asks for the key.');
  const { terminal, confirmed, closeTerminal } = await prompt();
  try {
    if (exists('gemini.env') && !(await confirmed(terminal, 'There is a key already. Replace it?'))) return console.log('The old key stays.');
    const key = (await terminal.askHidden('Paste the Gemini key and press Enter (nothing appears while you paste): ')).trim();
    if (!/^[\w.-]{30,200}$/.test(key)) throw new Stop('This does not look like a Gemini key. Copy it again with the copy button. Nothing was saved.');
    saveSettings('gemini.env', { GEMINI_API_KEY: key });
    console.log('Saved. You can close this window and tell us it is done.');
  } finally {
    closeTerminal();
  }
});
