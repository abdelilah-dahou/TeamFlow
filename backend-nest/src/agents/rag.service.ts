import { BadRequestException, Injectable } from '@nestjs/common';
import { requireProject } from '../common/access.js';
import { storeDocuments } from '../engine/rag/knowledge.js';
import { SAMPLE_DOCUMENTS } from '../engine/rag/sample-documents.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId, assertMayRunAgents } from './agent-access.js';

@Injectable()
export class AgentRagService {
  constructor(private prisma: PrismaService) {}

  /** Stores the example documents, for the whole workspace or for one project. */
  async ingestRAG(projectId: unknown, user: any) {
    const organizationId = agentOrganizationId(user);
    assertMayRunAgents(user, 'trigger RAG ingestion');
    const project = projectId ? await requireProject(this.prisma, this.projectNumber(projectId), user) : undefined;
    const count = await storeDocuments(
      { db: this.prisma },
      { organizationId, projectId: project?.id },
      SAMPLE_DOCUMENTS,
    );
    return { message: `Successfully ingested ${count} scoped knowledge chunks.`, chunks_ingested: count };
  }

  private projectNumber(value: unknown): number {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('project_id must be a project number');
    return id;
  }
}
