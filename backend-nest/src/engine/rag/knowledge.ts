import { Prisma } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import { generateEmbedding } from './embeddings.js';

type Database = Pick<EngineDeps, 'db'>;

/** Documents the agents can look things up in. Every one belongs to a workspace, and maybe to a project. */
interface Scope {
  organizationId: number;
  projectId?: number;
}
interface Document {
  filePath: string;
  content: string;
  metadata?: Prisma.InputJsonObject;
}

const asVector = (text: string) => Prisma.sql`${JSON.stringify(generateEmbedding(text))}::text::extensions.vector`;

/** Stores the documents. One that is already there, by its path, is replaced. */
export async function storeDocuments(deps: Database, scope: Scope, documents: readonly Document[]): Promise<number> {
  const { organizationId, projectId = null } = scope;
  const filePaths = documents.map(({ filePath }) => filePath);
  await deps.db.$transaction(async (tx) => {
    // One at a time per workspace, so two clicks cannot store a document twice.
    await tx.$executeRaw`SELECT id FROM organizations_organization WHERE id = ${organizationId} FOR NO KEY UPDATE`;
    await tx.codebaseEmbedding.deleteMany({
      where: { organizationId, projectId, chunkIndex: 0, filePath: { in: filePaths } },
    });
    // Raw, because Prisma cannot write a vector.
    const rows = documents.map(
      ({ filePath, content, metadata = {} }) =>
        Prisma.sql`(${organizationId}, ${projectId}::int, ${filePath}, ${content}, ${JSON.stringify(metadata)}::jsonb, ${asVector(content)})`,
    );
    await tx.$executeRaw`
      INSERT INTO agents_codebaseembedding (organization_id, project_id, file_path, content, metadata, embedding)
      VALUES ${Prisma.join(rows)}`;
  });
  return documents.length;
}

/** The stored texts closest to the question, best first. */
export async function findSimilar(
  deps: Database,
  query: string,
  { organizationId, projectId }: Scope,
  limit: number,
): Promise<{ filePath: string; content: string }[]> {
  if (!query) return [];
  const inProject = projectId === undefined ? Prisma.empty : Prisma.sql`AND project_id = ${projectId}`;
  return deps.db.$queryRaw`
    SELECT file_path AS "filePath", content
    FROM agents_codebaseembedding
    WHERE organization_id = ${organizationId} ${inProject}
    ORDER BY embedding OPERATOR(extensions.<=>) ${asVector(query)}, id
    LIMIT ${limit}`;
}

/** What an agent is given to read before it answers. Word for word as before: saved prompts depend on it. */
export async function retrieveContext(deps: Database, query: string, scope: Scope, limit = 3): Promise<string[]> {
  const found = await findSimilar(deps, query, scope, limit);
  if (found.length) return found.map(({ filePath, content }) => `[${filePath}] ${content}`);
  return [
    `Context for query '${query}': TeamFlow SaaS platform with Django backend (JWT auth, PostgreSQL) ` +
      'and Next.js 16 frontend (Tailwind CSS, TypeScript).',
  ];
}
