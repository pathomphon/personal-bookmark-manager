import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { RuntimeConfigModule } from './config/runtime-config.module.js';

@Module({
  imports: [RuntimeConfigModule, AuthModule],
})
export class AppModule {}
