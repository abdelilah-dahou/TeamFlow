import { AgentRagService } from './rag.service.js';

const user = { id: 7, organizationId: 3, role: 'tech_lead' };

function setup() {
  const tx = { $executeRaw: vi.fn(), codebaseEmbedding: { deleteMany: vi.fn() } };
  const prisma = {
    project: { findFirst: vi.fn().mockResolvedValue({ id: 5 }) },
    $transaction: vi.fn((work: any) => work(tx)),
  };
  return { tx, prisma, service: new AgentRagService(prisma as any) };
}

it('stores the example documents for a project, replacing the ones already there', async () => {
  const { tx, service } = setup();
  expect(await service.ingestRAG(5, user)).toEqual({
    message: 'Successfully ingested 5 scoped knowledge chunks.',
    chunks_ingested: 5,
  });
  expect(tx.codebaseEmbedding.deleteMany.mock.calls[0][0].where).toMatchObject({ organizationId: 3, projectId: 5 });
});

it('stores them for the whole workspace without a project', async () => {
  const { tx, prisma, service } = setup();
  await service.ingestRAG(undefined, user);
  expect(prisma.project.findFirst).not.toHaveBeenCalled();
  expect(tx.codebaseEmbedding.deleteMany.mock.calls[0][0].where).toMatchObject({ projectId: null });
});

it('refuses members, projects of others and nonsense', async () => {
  const { prisma, service } = setup();
  await expect(service.ingestRAG(5, { ...user, role: 'member' })).rejects.toThrow('Only Tech Lead');
  prisma.project.findFirst.mockResolvedValue(null);
  await expect(service.ingestRAG(6, user)).rejects.toThrow('Project not found');
  await expect(service.ingestRAG('x', user)).rejects.toThrow('project_id must be');
  expect(prisma.$transaction).not.toHaveBeenCalled();
});
