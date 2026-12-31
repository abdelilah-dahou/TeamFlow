import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { bridgeHeaders, requirePythonServiceUrl } from '../common/python-bridge.js';
import { agentOrganizationId, assertMayRunAgents } from './agent-access.js';

@Injectable()
export class AgentRagService {
  constructor(private httpService: HttpService) {}

  async ingestRAG(projectId: number | undefined, user: any) {
    agentOrganizationId(user);
    assertMayRunAgents(user, 'trigger RAG ingestion');
    const baseUrl = requirePythonServiceUrl();
    try {
      const response = await this.httpService.axiosRef.post(
        `${baseUrl}/api/agents/ingest-rag/`,
        projectId ? { project_id: projectId } : {},
        { headers: bridgeHeaders(user), timeout: 15000 },
      );
      return response.data;
    } catch {
      throw new ServiceUnavailableException(
        'RAG ingestion could not be confirmed. Check the Python AI service and retry.',
      );
    }
  }
}
