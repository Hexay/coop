import { type Span } from '@opentelemetry/api';
import { uid } from 'uid';
import { vi } from 'vitest';

import createOrg from '../test/fixtureHelpers/createOrg.js';
import createUser from '../test/fixtureHelpers/createUser.js';
import { makeTransactionalTestWithFixture } from '../test/harness/transactionalTest.js';

// Drives a real API-key-protected route through the app's error handler, so
// the status is what an API client actually sees.
describe('API key middleware through the HTTP stack (#676)', () => {
  const testWithFixture = makeTransactionalTestWithFixture(async ({ deps }) => {
    const { apiKey } = await createOrg(
      {
        KyselyPg: deps.KyselyPg,
        ModerationConfigService: deps.ModerationConfigService,
        ApiKeyService: deps.ApiKeyService,
      },
      uid(),
    );
    return { apiKey };
  });

  testWithFixture(
    'answers 503 when the key lookup fails',
    async ({ request, apiKey, deps }) => {
      const dbError = new Error('connect ECONNREFUSED 127.0.0.1:5432');
      const validateApiKey = vi
        .spyOn(deps.ApiKeyService, 'validateApiKey')
        .mockRejectedValue(dbError);
      const activeSpan = {
        isRecording: () => true,
        recordException: vi.fn(),
        setStatus: vi.fn(),
      };
      const getActiveSpan = vi
        .spyOn(deps.Tracer, 'getActiveSpan')
        .mockReturnValue(activeSpan as unknown as Span);
      try {
        const res = await request
          .post('/api/v1/items/async')
          .set('x-api-key', apiKey)
          .send({ items: [] });
        expect(res.status).toBe(503);
        expect(res.headers['retry-after']).toBeUndefined();
        expect(res.text).not.toContain('ECONNREFUSED');
        expect(activeSpan.recordException).toHaveBeenCalledWith(dbError);
        expect(activeSpan.setStatus).not.toHaveBeenCalled();
      } finally {
        validateApiKey.mockRestore();
        getActiveSpan.mockRestore();
      }
    },
  );

  testWithFixture(
    'still answers 401 for an unknown key',
    async ({ request }) => {
      const res = await request
        .post('/api/v1/items/async')
        .set('x-api-key', 'not-a-real-key')
        .send({ items: [] });
      expect(res.status).toBe(401);
    },
  );

  testWithFixture(
    'still logs in through GraphQL when an API key header is sent',
    async ({ request, deps }) => {
      const { org } = await createOrg(deps);
      const password = 'Api-key-login-test-password-123!';
      const { user } = await createUser(deps.KyselyPg, org.id, {
        approvedByAdmin: true,
        loginMethods: ['password'],
        password,
      });
      const res = await request
        .post('/api/v1/graphql')
        .set('x-api-key', 'any-key')
        .send({
          query: `mutation Login($input: LoginInput!) {
            login(input: $input) { __typename }
          }`,
          variables: { input: { email: user.email, password } },
        });
      expect(res.body.data?.login.__typename).toBe('LoginSuccessResponse');
      expect(res.headers['set-cookie']).toBeDefined();
    },
  );

  testWithFixture(
    'answers 401 for a missing key without looking it up',
    async ({ request, deps }) => {
      const validateApiKey = vi.spyOn(deps.ApiKeyService, 'validateApiKey');
      try {
        const res = await request
          .post('/api/v1/items/async')
          .send({ items: [] });
        expect(res.status).toBe(401);
        expect(validateApiKey).not.toHaveBeenCalled();
      } finally {
        validateApiKey.mockRestore();
      }
    },
  );
});
