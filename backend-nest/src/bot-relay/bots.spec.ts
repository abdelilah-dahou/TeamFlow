import { readFileSync } from 'node:fs';
import { BOTS, botOf } from './bots.js';

describe('the fixed list of bots', () => {
  it("is the same as the relay's own list", () => {
    const relay = readFileSync(new URL('../../../cli/teamflow_cli/bot_relay.py', import.meta.url), 'utf8');
    const list = /^BOTS = \{\n([\s\S]*?)^\}/m.exec(relay.replaceAll('\r', ''))![1];
    const theirs = [...list.matchAll(/"([^"]+)": "([^"]+)"/g)].map(([, slug, name]) => [slug, name]);
    expect(theirs).toEqual(BOTS.map(({ slug, name }) => [slug, name]));
  });

  it('knows a bot by the key of its seat only', () => {
    expect(botOf('custom-identity-hub')).toBe('identity-hub');
    for (const key of ['audit', 'custom-', 'custom-audit-2', 'custom-teamflow', '', undefined]) expect(botOf(key)).toBeNull();
  });
});
