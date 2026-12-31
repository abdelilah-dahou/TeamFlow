import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { bridgeHeaders, requirePythonServiceUrl } from '../common/python-bridge.js';
import { agentOrganizationId } from './agent-access.js';

@Injectable()
export class AgentStatusService {
  constructor(private httpService: HttpService) {}

  async getStatus(user: any) {
    agentOrganizationId(user);
    const baseUrl = requirePythonServiceUrl();
    try {
      const response = await this.httpService.axiosRef.get(
        `${baseUrl}/api/agents/status/`,
        { headers: bridgeHeaders(user), timeout: 10000 },
      );
      return response.data;
    } catch {
      throw new ServiceUnavailableException('Unable to verify agent runtime status');
    }
  }
}
