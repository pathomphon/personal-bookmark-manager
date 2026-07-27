import { afterEach, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../../src/create-app.js';

describe('createApp', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('creates and initializes a Nest application', async () => {
    app = await createApp();
    await app.init();
    expect(app.getHttpServer()).toBeDefined();
  });
});
