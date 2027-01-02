// Started by npx, which puts the pinned command line on the PATH: prints where its program is.
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';

const path = Object.entries(process.env).find(([name]) => name.toUpperCase() === 'PATH')[1];
for (const folder of path.split(delimiter)) {
  const program = resolve(folder, '../vercel');
  if (!existsSync(join(program, 'package.json'))) continue;
  const { version, bin } = JSON.parse(readFileSync(join(program, 'package.json'), 'utf8'));
  if (version !== process.argv[2]) continue;
  console.log(join(program, bin.vercel));
  break;
}
