// Lists what go-online.mjs made, and removes only that, after asking in a real terminal.
//
//   node scripts/online/undo.mjs --list     only lists
//   node scripts/online/undo.mjs            asks, then removes
//
// The tables on Supabase stay: they can hold people's work, and the free plan has no backup.
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { exists, readMade, saveMade, Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { existingProjects } from './lib/parts.mjs';
import { prompt } from './lib/prompt.mjs';
import { TARGET } from './lib/target.mjs';
import { removeProject, teamId } from './lib/vercel.mjs';

/** Made by these commands, in this folder. Any other file there is left alone. */
const FILES = ['api.env', 'web.env', 'owner.env', 'random.env', 'gemini.env', 'relay.env', 'relay.state.json', 'relay.practice.json', 'relay.lock'];

async function removeProjects({ terminal, confirmed }, team, projects) {
  if (!projects.length) return;
  if (!(await confirmed(terminal, `Remove ${projects.map(({ name }) => name).join(' and ')} from Vercel? The site stops at once, and this cannot be undone.`))) {
    throw new Stop('Nothing was removed.');
  }
  for (const project of projects) {
    await removeProject(team, project);
    const made = readMade();
    made.projects = Object.fromEntries(Object.entries(made.projects).filter(([, { id }]) => id !== project.id));
    saveMade({ ...made, passed: {}, agentRuns: false, relayWorkspace: undefined });
    console.log(`${project.name}: removed`);
  }
}

async function removeFiles({ terminal, confirmed }, files) {
  if (!files.length) return;
  const question = 'Remove the settings files too? GitHub and Slack connections saved in the database can then never be used again.';
  if (!(await confirmed(terminal, question))) return console.log('The settings files stay. Going online again will use them.');
  for (const name of files) unlinkSync(join(TARGET.folder, name));
  console.log(`Removed: ${files.join(', ')}`);
}

await main(async (args) => {
  if (args.length && args.join() !== '--list') throw new Stop('Use undo.mjs, or undo.mjs --list. Nothing was removed.');
  const team = await teamId();
  const projects = Object.values(await existingProjects(team, readMade())).filter(Boolean);
  const files = FILES.filter(exists);
  console.log(`Made by these commands:\n  Vercel, team ${TARGET.team}: ${projects.map(({ name }) => `${name}, with its settings and versions`).join('; ') || 'nothing'}`);
  console.log(`  ${TARGET.folder}: ${files.join(', ') || 'nothing'}`);
  console.log(`  Supabase ${TARGET.supabase.project}: the tables. They stay; nobody can reach them from outside.`);
  if (args.length || !(projects.length || files.length)) return;
  const questions = await prompt();
  try {
    await removeProjects(questions, team, projects);
    await removeFiles(questions, files);
  } finally {
    questions.closeTerminal();
  }
});
