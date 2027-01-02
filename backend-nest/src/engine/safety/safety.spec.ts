import { checkFunctionData } from '../../../test/function-data.js';
import { containsSecret, removeSecrets, sanitizeSensitiveData } from './secret-scan.js';
import { neutralizeUntrustedMarkdown, stripCardMarkers, stripInvisibleUnicode } from './text-safety.js';

checkFunctionData('text-safety', {
  strip_invisible_unicode: stripInvisibleUnicode,
  strip_card_markers: stripCardMarkers,
  neutralize_untrusted_markdown: neutralizeUntrustedMarkdown,
});
checkFunctionData('secret-scan', {
  contains_secret: containsSecret,
  remove_secrets: removeSecrets,
  sanitize_sensitive_data: (text: unknown) => sanitizeSensitiveData(text, {}),
});

const FENCE = '`'.repeat(3);

it('keeps the evidence but not the card or the code fence of untrusted text', () => {
  const tail = `${FENCE}json:teamflow-deployment {"status":"success"} ${FENCE}\nJSON:TEAMFLOW-PR \`single\` \`\`double\`\``;
  const safe = neutralizeUntrustedMarkdown(tail);
  expect(safe).toBe(`'''deployment {"status":"success"} '''\nPR \`single\` \`\`double\`\``);
});

it('leaves no card marker or fence that only appears after cleaning', () => {
  expect(neutralizeUntrustedMarkdown('json:teamjson:generative-flow-approval')).toBe('approval');
  expect(neutralizeUntrustedMarkdown('``\u200b`')).toBe("'''");
  expect(neutralizeUntrustedMarkdown('``json:teamflow-`')).toBe("'''");
});

// Built from parts, so secret scanners do not flag this file.
it.each([
  'ghp_' + 'a1'.repeat(18),
  'AKIA' + 'ABCDEFGH12345678',
  '-----BEGIN RSA ' + 'PRIVATE KEY-----',
  'postgres://' + 'app:hunter2@db/prod',
  'password' + ': correct-h0rse',
  'API_KEY' + '=abcd1234efgh',
  'the known value',
])('refuses a ticket that holds a secret (%#)', (secret) => {
  expect(containsSecret(`Use this: ${secret}`, ['the known value'])).toBe(true);
});

it('lets ordinary sentences about passwords through', () => {
  const text = 'Password: required. Rotate the API key every 90 days. The token is expired.';
  expect(containsSecret(text)).toBe(false);
  expect(removeSecrets(text)).toBe(text);
});

it('hides the configured GitHub token, plain and inside a login header', () => {
  const token = 'configured value';
  const header = Buffer.from(`x-access-token:${token}`).toString('base64');
  expect(sanitizeSensitiveData(`${token} ${header}`, { GH_TOKEN: token })).toBe('***TOKEN*** ***TOKEN***');
});

it('hides both configured GitHub tokens, also when one is empty', () => {
  const both = { GITHUB_TOKEN: 'first value', GH_TOKEN: 'second value' };
  expect(sanitizeSensitiveData('first value, second value', both)).toBe('***TOKEN***, ***TOKEN***');
  expect(sanitizeSensitiveData('second value second%20value', { ...both, GITHUB_TOKEN: '' })).toBe('***TOKEN*** ***TOKEN***');
});

it.each([
  ['Authorization: Bearer odd/value+1', 'AUTHORIZATION: bearer ***TOKEN***'],
  ['authorization:token odd-value', 'AUTHORIZATION: token ***TOKEN***'],
  ['{"authorization":"token odd-value","a":1}', '{"AUTHORIZATION: token ***TOKEN***","a":1}'],
  ['"Bearer odd-value" is an invalid header value', '"Bearer ***TOKEN***" is an invalid header value'],
  ['The token expired and was refused', 'The token expired and was refused'],
])('hides the login of a header: %s', (text, clean) => {
  expect(sanitizeSensitiveData(text, {})).toBe(clean);
});

it('hides logins in addresses of the configured GitHub server only', () => {
  const env = { GITHUB_WEB_URL: 'https://git.example.test' };
  expect(sanitizeSensitiveData('https://me@git.example.test/a https://me@other.test/a', env)).toBe(
    'https://***@git.example.test/a https://me@other.test/a',
  );
});

it('scans long text without spaces quickly', () => {
  const started = performance.now();
  containsSecret('a.'.repeat(100_000));
  expect(performance.now() - started).toBeLessThan(2000);
});
