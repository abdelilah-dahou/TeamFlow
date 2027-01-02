import { isQuestion } from '../registry/mentions.js';
import { stripInvisibleUnicode } from '../safety/text-safety.js';
import { WORD_END, WORD_START } from '../safety/unicode.js';

/**
 * The two orders in a comment that do more than ask for an answer: a staging deployment, and
 * closing the ticket. An order counts only when a whole sentence says that and nothing else.
 * Any doubt (a question, a "not", an "if", a quote, a word not listed here) makes it a question.
 */
const words = (list: string) => new RegExp(`${WORD_START}(?:${list})${WORD_END}`, 'u');
const NEGATION = new RegExp(`n't${WORD_END}|${WORD_START}n'`, 'u');
const DOUBT = words(
  'not|never|no|nor|dont|doesnt|cant|cannot|without|stop|cancel|abort|wait|hold|instead|' +
    'if|when|once|after|until|unless|before|later|tomorrow|yet|maybe|perhaps|should|would|could|might|' +
    'ne|pas|non|jamais|aucun|aucune|sans|annule|annuler|annulez|arrete|arreter|arretez|attends|attendez|evite|evitez|sauf|' +
    'si|quand|lorsque|une fois|apres|avant|demain|plus tard|peut-etre|faut-il|faudrait|devrait|devrions|pourrait',
);

const POLITE_START = new RegExp(
  "^(?:(?:hi|hello|hey|ok|okay|yes|please|now|then|go ahead and|bonjour|salut|oui|merci de|s'il (?:te|vous) plait|stp|svp|maintenant|vas-y|allez-y)[\\s,:]+)+",
  'u',
);
const POLITE_END = new RegExp(
  "(?:[\\s,]+(?:please|now|right away|again|asap|thanks|thank you|s'il (?:te|vous) plait|stp|svp|merci|maintenant|tout de suite|immediatement|a nouveau|encore))+$",
  'u',
);

const whole = (...patterns: string[]) => new RegExp(`^(?:${patterns.join('|')})$`, 'u');

const STAGING = '(?:the )?staging(?: environment| server)?';
const WHAT = '(?:main|the main branch|the latest changes|the (?:latest |current )?(?:version|build|code|app|application|project|site|website))';
const PREPRODUCTION = "(?:en|sur|sur le|sur la|sur l'environnement de|dans|vers) (?:staging|pre-?production|preprod|recette)";
const QUOI = "(?:main|la branche main|la (?:derniere )?version|le (?:code|projet|site)|l'(?:application|appli))";
const DEPLOY = whole(
  `(?:re-?)?deploy (?:${WHAT} )?(?:to|on|in) ${STAGING}`,
  `(?:start|launch|trigger|run|request) (?:a|the) (?:new )?(?:staging deployment|deployment (?:to|on) ${STAGING})`,
  `(?:re)?deplo(?:ie|yez|yer) (?:${QUOI} )?${PREPRODUCTION}`,
  `(?:mets|mettez|mettre) ${QUOI} ${PREPRODUCTION}`,
  `(?:lance|lancez|lancer|demarre|demarrez|demarrer) (?:le|un) deploiement ${PREPRODUCTION}`,
);

const TICKET = '(?:this|the) (?:ticket|task|issue)';
const LE_TICKET = '(?:(?:ce|le) ticket|(?:cette|la) tache)';
const CLOSE = whole(
  `(?:close|approve|approve and close|validate and close) ${TICKET}`,
  `mark (?:${TICKET}|it|this) (?:as )?(?:done|closed|complete|completed)`,
  `(?:set|move) ${TICKET} to done`,
  `(?:ferme|fermez|fermer|cloture|cloturez|cloturer|approuve|approuvez|approuver|valide et ferme|validez et fermez) ${LE_TICKET}`,
  `(?:marque|marquez|marquer|passe|passez|passer|mets|mettez|mettre) ${LE_TICKET} (?:comme |a |en )?(?:termine|terminee|fini|finie|fait|faite|done)`,
);

/** Small letters, without accents. */
const plain = (text: string) =>
  stripInvisibleUnicode(text).replaceAll('\u2019', "'").toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** The sentences that may be orders, without names and politeness. None when anything in the comment raises a doubt. */
function sentences(prompt: string): string[] {
  const text = plain(prompt);
  if (isQuestion(prompt) || /[?\uFF1F"\u00AB\u00BB\u201C\u201D`]/.test(text) || NEGATION.test(text) || DOUBT.test(text)) return [];
  return text
    .split(/[.!](?=\s|$)|\n/)
    .map((sentence) => sentence.replace(/@[a-z0-9_-]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,:]*(?:(?:and|et) )?/, '').trim())
    .filter((sentence) => sentence.length <= 200)
    .map((sentence) => sentence.replace(POLITE_START, '').replace(POLITE_END, ''));
}

export const ordersStagingDeployment = (prompt: string) => sentences(prompt).some((sentence) => DEPLOY.test(sentence));

export const ordersClosing = (prompt: string) => sentences(prompt).some((sentence) => CLOSE.test(sentence));

/** Whether the comment talks about a deployment at all, so that the answer can say that none was started. */
export const mentionsDeployment = (prompt: string) => /deplo[iy]/.test(plain(prompt));
