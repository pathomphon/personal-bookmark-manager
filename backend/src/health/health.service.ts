import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

const serviceUnavailableBody = {
  statusCode: 503,
  code: 'SERVICE_UNAVAILABLE',
  message: 'Service temporarily unavailable',
} as const;

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.prisma.ping();
    } catch {
      throw new ServiceUnavailableException(serviceUnavailableBody);
    }

    return { status: 'ok' };
  }
}
