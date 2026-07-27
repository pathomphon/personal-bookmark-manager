import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { RuntimeConfigModule } from './config/runtime-config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { MeModule } from './me/me.module.js';

@Module({
  imports: [
    RuntimeConfigModule,
    DatabaseModule,
    AuthModule,
    HealthModule,
    MeModule,
  ],
})
export class AppModule {}
