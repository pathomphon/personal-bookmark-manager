import { Global, Module } from '@nestjs/common';
import { parseRuntimeConfig, RUNTIME_CONFIG } from './runtime-config.js';

@Global()
@Module({
  providers: [
    {
      provide: RUNTIME_CONFIG,
      useFactory: () => parseRuntimeConfig(process.env),
    },
  ],
  exports: [RUNTIME_CONFIG],
})
export class RuntimeConfigModule {}
