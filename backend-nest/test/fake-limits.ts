/** The table of the limits, counting as the database does but without its clock. Needs JWT_SECRET. */
export function fakeLimits() {
  const hits = new Map<string, number>();
  const isCount = (sql: TemplateStringsArray) => sql.join('').includes('rate_limit_bucket');
  return {
    hits,
    isCount,
    countHit: async (_sql: TemplateStringsArray, key: string) => {
      hits.set(key, (hits.get(key) ?? 0) + 1);
      return [{ hits: hits.get(key), wait: 60 }];
    },
    rateLimitBucket: {
      findMany: async ({ where }: any) => [...hits.keys()].filter((key) => key.startsWith(where.key.startsWith)).map((key) => ({ key })),
      deleteMany: async ({ where }: any) => ({ count: Number(hits.delete(where.key)) }),
    },
  };
}
