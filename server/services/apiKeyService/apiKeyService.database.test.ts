import crypto from 'node:crypto';
import { vi } from 'vitest';

import createOrg from '../../test/fixtureHelpers/createOrg.js';
import { makeTransactionalTestWithFixture } from '../../test/harness/transactionalTest.js';
import { LAST_USED_AT_WRITE_INTERVAL_MS } from './apiKeyService.js';

describe('ApiKeyService database behavior', () => {
  const testWithOrgs = makeTransactionalTestWithFixture(async ({ deps }) => {
    const orgA = await createOrg(deps);
    const orgB = await createOrg(deps);
    return { orgA, orgB };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  testWithOrgs(
    'stores a hashed new key without invalidating existing keys',
    async ({ deps, orgA, orgB }) => {
      expect(
        await deps.ApiKeyService.validateApiKey(orgA.apiKey),
      ).toMatchObject({
        orgId: orgA.org.id,
      });

      const result = await deps.ApiKeyService.createApiKey(
        orgA.org.id,
        'Test Key',
        'Test Description',
        null,
      );
      const hash = crypto
        .createHash('sha256')
        .update(result.apiKey)
        .digest('hex');

      expect(result.apiKey).toMatch(/^[a-f0-9]{64}$/);
      expect(result.record).toMatchObject({
        orgId: orgA.org.id,
        keyHash: hash,
        name: 'Test Key',
        description: 'Test Description',
        isActive: true,
        createdBy: null,
      });
      expect(await deps.ApiKeyService.getApiKeysForOrg(orgA.org.id)).toEqual(
        expect.arrayContaining([result.record]),
      );
      expect(
        await deps.ApiKeyService.validateApiKey(orgA.apiKey),
      ).toMatchObject({
        orgId: orgA.org.id,
      });
      expect(
        await deps.ApiKeyService.validateApiKey(result.apiKey),
      ).toMatchObject({
        orgId: orgA.org.id,
      });
      expect(
        await deps.ApiKeyService.validateApiKey(orgB.apiKey),
      ).toMatchObject({
        orgId: orgB.org.id,
      });
    },
  );

  testWithOrgs(
    'returns the active key for the requested organization',
    async ({ deps, orgA, orgB }) => {
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgA.org.id),
      ).toMatchObject({
        orgId: orgA.org.id,
        keyHash: crypto.createHash('sha256').update(orgA.apiKey).digest('hex'),
        isActive: true,
      });
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgB.org.id),
      ).toMatchObject({
        orgId: orgB.org.id,
        keyHash: crypto.createHash('sha256').update(orgB.apiKey).digest('hex'),
        isActive: true,
      });
    },
  );

  testWithOrgs(
    'returns null when there is no active key',
    async ({ deps, orgA, orgB }) => {
      const key = await deps.ApiKeyService.getActiveApiKeyForOrg(orgA.org.id);
      await deps.ApiKeyService.deleteApiKey(key!.id, orgA.org.id);

      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgA.org.id),
      ).toBeNull();
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgB.org.id),
      ).toMatchObject({
        orgId: orgB.org.id,
        isActive: true,
      });
    },
  );

  testWithOrgs(
    'validates a key by its hash and updates last-used time',
    async ({ deps, orgA, orgB }) => {
      const validationTime = new Date('2026-01-02T03:04:05.000Z');
      vi.setSystemTime(validationTime);

      expect(
        await deps.ApiKeyService.validateApiKey(orgA.apiKey),
      ).toMatchObject({
        orgId: orgA.org.id,
      });
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgA.org.id),
      ).toMatchObject({
        lastUsedAt: validationTime,
      });
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgB.org.id),
      ).toMatchObject({
        lastUsedAt: null,
      });
    },
  );

  testWithOrgs(
    'writes last-used time at most once per interval',
    async ({ deps, orgA }) => {
      const firstUse = new Date('2026-01-02T03:04:05.000Z');
      const lastUsedAt = async () =>
        (await deps.ApiKeyService.getActiveApiKeyForOrg(orgA.org.id))
          ?.lastUsedAt;

      vi.setSystemTime(firstUse);
      await deps.ApiKeyService.validateApiKey(orgA.apiKey);

      vi.setSystemTime(firstUse.getTime() + LAST_USED_AT_WRITE_INTERVAL_MS - 1);
      await deps.ApiKeyService.validateApiKey(orgA.apiKey);
      expect(await lastUsedAt()).toEqual(firstUse);

      const later = new Date(
        firstUse.getTime() + LAST_USED_AT_WRITE_INTERVAL_MS,
      );
      vi.setSystemTime(later);
      await deps.ApiKeyService.validateApiKey(orgA.apiKey);
      expect(await lastUsedAt()).toEqual(later);
    },
  );

  testWithOrgs(
    'does not update last-used time for an invalid key',
    async ({ deps, orgA, orgB }) => {
      expect(await deps.ApiKeyService.validateApiKey('invalid-key')).toBeNull();
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgA.org.id),
      ).toMatchObject({
        lastUsedAt: null,
      });
      expect(
        await deps.ApiKeyService.getActiveApiKeyForOrg(orgB.org.id),
      ).toMatchObject({
        lastUsedAt: null,
      });
    },
  );
});
