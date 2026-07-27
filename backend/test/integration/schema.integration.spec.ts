import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../../src/generated/prisma/client.js';

interface IndexRow {
  readonly indexname: string;
}

const connectionString = process.env.DATABASE_URL;

if (connectionString === undefined) {
  throw new Error('DATABASE_URL must be set by the safe integration runner');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

describe('Prisma schema', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('preserves bookmarks while nulling their collection after deletion', async () => {
    const collection = await prisma.collection.create({
      data: {
        name: 'Alice reading list',
        ownerId: 'alice',
      },
    });
    const bookmark = await prisma.bookmark.create({
      data: {
        url: 'https://example.com/article',
        title: 'Article',
        ownerId: 'alice',
        collectionId: collection.id,
      },
    });

    await prisma.collection.delete({ where: { id: collection.id } });

    await expect(
      prisma.bookmark.findUniqueOrThrow({ where: { id: bookmark.id } }),
    ).resolves.toMatchObject({ id: bookmark.id, collectionId: null });
  });

  it('creates indexes for collection and bookmark ownership queries', async () => {
    const indexes = await prisma.$queryRaw<IndexRow[]>`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('Collection_ownerId_idx', 'Bookmark_ownerId_collectionId_idx')
    `;

    expect(indexes.map(({ indexname }) => indexname).sort()).toEqual([
      'Bookmark_ownerId_collectionId_idx',
      'Collection_ownerId_idx',
    ]);
  });
});
