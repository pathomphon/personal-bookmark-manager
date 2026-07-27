import { Module } from '@nestjs/common';
import { RuntimeConfigModule } from './config/runtime-config.module.js';

@Module({
  imports: [RuntimeConfigModule],
})
export class AppModule {}
