import { WORD_END, WORD_START } from '../safety/unicode.js';
import { AGENT_ALIASES } from './aliases.js';
import { AGENT_SEATS } from './seats.js';

const NAMES = new Set([...AGENT_SEATS.map(({ key }) => key), ...Object.keys(AGENT_ALIASES)]);
const EVERYONE = new Set(['all', 'swarm', 'team']);

/** The agents mentioned with @ in a comment, once each and in order. @swarm and @team count as "all". */
export function extractAgentTags(text: string): string[] {
  const tags = new Set<string>();
  for (const [, name] of text.toLowerCase().matchAll(/@([a-z0-9_-]+)/g)) {
    if (NAMES.has(name)) tags.add(name);
    else if (EVERYONE.has(name)) tags.add('all');
  }
  return [...tags];
}

const phrase = (words: string) => new RegExp(`${WORD_START}(?:${words})${WORD_END}`, 'iu');

/**
 * Orders a person may give in a comment. They start real Git or build work, so only whole phrases
 * count: "Add push notifications" or "pull request feedback" must not pull or push anything.
 */
const DIRECTIVES = {
  pull: phrase(
    'git pull|pull (?:the )?latest(?: changes| code)?|pull code|sync(?:hroni[sz]e)? (?:the workspace )?with main|' +
      'synchronise le code|fetch main',
  ),
  build: phrase(
    'run (?:the )?build|build the project|run (?:the )?(?:static )?checks|compile the project|' +
      'lance le build|tester le projet',
  ),
  push: phrase('git push|push (?:the |this |your |my )?(?:feature )?branch'),
};
export type Directive = keyof typeof DIRECTIVES;

const QUESTION = new RegExp(`^(?:how|what|why|when|should|can|could|would|est-ce que|comment)${WORD_END}`, 'iu');

export function isQuestion(prompt: string | null | undefined): boolean {
  const text = (prompt ?? '').trim();
  return text.endsWith('?') || QUESTION.test(text);
}

/** Never for a question. */
export function detectDirectives(prompt: string | null | undefined): Set<Directive> {
  const text = prompt ?? '';
  if (isQuestion(text)) return new Set();
  return new Set((Object.keys(DIRECTIVES) as Directive[]).filter((name) => DIRECTIVES[name].test(text)));
}
