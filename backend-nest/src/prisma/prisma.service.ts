import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client.js';
import { closeDatabasePool, databaseAdapter } from './database.js';

/** Connects at the first query, so a sleeping database cannot stop the API from starting. */
@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor() {
    super({ adapter: databaseAdapter() });
  }

  async onApplicationShutdown() {
    await this.$disconnect();
    await closeDatabasePool();
  }
}
