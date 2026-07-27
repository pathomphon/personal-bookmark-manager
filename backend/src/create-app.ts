import { type INestApplication, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

export function loggerLevelsForEnvironment(
  nodeEnv: string | undefined,
): false | LogLevel[] {
  if (nodeEnv === 'test') return false;
  if (nodeEnv === 'development') {
    return ['error', 'warn', 'log', 'debug', 'verbose'];
  }
  return ['error', 'warn', 'log'];
}

export async function createApp(): Promise<INestApplication> {
  return NestFactory.create(AppModule, {
    logger: loggerLevelsForEnvironment(process.env.NODE_ENV),
  });
}
