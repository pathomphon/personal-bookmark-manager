import type { INestApplication } from '@nestjs/common';
import { createApp } from './create-app.js';

export type ApplicationFactory = () => Promise<INestApplication>;

export async function startServer(
  applicationFactory: ApplicationFactory = createApp,
  port: string | number = process.env.PORT ?? 3000,
): Promise<INestApplication> {
  const app = await applicationFactory();
  app.enableShutdownHooks();
  await app.listen(port);
  return app;
}
