import { Global, Module } from '@nestjs/common';
import { RuntimeConfigModule } from '../config/runtime-config.module.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  imports: [RuntimeConfigModule],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class DatabaseModule {}
