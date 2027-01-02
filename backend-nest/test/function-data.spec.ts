import { readFileSync } from 'node:fs';
import { compareCase, packOutput, unpackInput, type Approval, type FunctionData } from './function-data.js';

const load = (group: string) =>
  JSON.parse(
    readFileSync(new URL(`../../parity/functions/data/${group}.json`, import.meta.url), 'utf8'),
  ) as FunctionData;

// A small correct port, enough to prove the check itself.
const cardMarkers = /json:(?:teamflow|generative)-/giu;
const hidden = /\p{Cf}|[\u{E0100}-\u{E01EF}]|\u034F|\u115F|\u1160|\u17B4|\u17B5|\u180E|\u3164|\uFFA0/gu;
const neutralize = (text: string | null) =>
  (text ?? '')
    .replace(/`{3,}/g, (run) => "'".repeat(run.length))
    .replace(hidden, '')
    .replace(cardMarkers, '');

async function problems(ported: (text: string) => unknown, approved: Approval[] = []) {
  const used = new Set<Approval>();
  const found: string[] = [];
  for (const item of load('text-safety').functions.neutralize_untrusted_markdown.cases) {
    const difference = await compareCase(item, ported, { name: `t/n/${item.name}`, approved, used });
    if (difference) found.push(`${item.name}: ${difference}`);
  }
  return { found, used };
}

describe('function data check', () => {
  it('accepts a correct port', async () => {
    expect((await problems(neutralize)).found).toEqual([]);
  });

  it('catches a planted difference and names the case', async () => {
    const { found } = await problems((text) => neutralize(text).replace(/'{7}/, "'''"));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('seven backticks');
  });

  it('accepts an approved difference, but only with the approved value', async () => {
    const port = (text: string) => neutralize(text).replace(/'{7}/, "'''");
    const approval = { case: 't/n/seven backticks', path: '$.result', reason: 'a test' };
    const good = await problems(port, [{ ...approval, new: "'''" }]);
    expect(good.found).toEqual([]);
    expect(good.used.size).toBe(1);
    expect((await problems(port, [{ ...approval, new: 'other' }])).found).toHaveLength(1);
  });

  it('catches an error where an answer was expected', async () => {
    const { found } = await problems(() => {
      throw new Error('broken');
    });
    expect(found.length).toBeGreaterThan(30);
  });

  it('counts long text in whole characters and shortens vectors', () => {
    expect(packOutput('🚀'.repeat(4001))).toMatchObject({ length: 4001 });
    expect(packOutput('🚀'.repeat(4000))).toBe('🚀'.repeat(4000));
    expect(packOutput(Array.from({ length: 200 }, (_, i) => (i === 3 ? 0.5 : 0)))).toEqual({
      $sparse: { '3': 0.5 },
      length: 200,
    });
    expect(unpackInput([{ $join: ['a', { $repeat: ['b', 3] }] }])).toEqual(['abbb']);
  });
});
