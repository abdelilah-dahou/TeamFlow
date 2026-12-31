import { checkFunctionData } from '../../../test/function-data.js';
import { generateEmbedding } from './embeddings.js';
import { findSimilar, retrieveContext } from './knowledge.js';
import { SAMPLE_DOCUMENTS } from './sample-documents.js';

const dot = (a: number[], b: number[]) =>
  a.length === b.length ? a.reduce((sum, value, i) => sum + value * b[i], 0) : 0;

checkFunctionData('embeddings', {
  generate_embedding: generateEmbedding,
  // The database compares vectors now; this shows that the stored numbers still compare the same.
  cosine_similarity: dot,
  sample_documents: () =>
    SAMPLE_DOCUMENTS.map(({ filePath, content, metadata }) => ({ file_path: filePath, content, metadata })),
});

it('finds the document that answers a question', () => {
  const question = generateEmbedding('JWT authentication refresh tokens');
  const closest = SAMPLE_DOCUMENTS.toSorted(
    (a, b) => dot(question, generateEmbedding(b.content)) - dot(question, generateEmbedding(a.content)),
  )[0];
  expect(closest.filePath).toContain('ADR-001');
});

describe('looking things up', () => {
  const scope = { organizationId: 3, projectId: 5 };
  const setup = (rows: unknown[]) => {
    const db = { $queryRaw: vi.fn().mockResolvedValue(rows) };
    return { db, deps: { db } as any };
  };

  it('gives agents the path and the text', async () => {
    const { deps } = setup([{ filePath: 'a.md', content: 'text' }]);
    expect(await retrieveContext(deps, 'login', scope)).toEqual(['[a.md] text']);
  });

  it('says what TeamFlow is when nothing is stored', async () => {
    const [text] = await retrieveContext(setup([]).deps, 'login', scope);
    expect(text).toContain("Context for query 'login': TeamFlow SaaS platform");
  });

  it('asks nothing without a question', async () => {
    const { deps, db } = setup([]);
    expect(await findSimilar(deps, '', scope, 3)).toEqual([]);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
});
