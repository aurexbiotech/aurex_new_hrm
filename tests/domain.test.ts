import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import {
  assertRuntime,
  hashPassword,
  verifyPassword,
  seal,
  unseal,
} from '../packages/domain/src/index.ts';
import { schemas, purchaseSchema } from '../packages/contracts/src/index.ts';
describe('credential and session controls', () => {
  it('uses independent salts and rejects a wrong password', () => {
    const first = hashPassword('secure-example-password');
    expect(first).not.toBe(hashPassword('secure-example-password'));
    expect(verifyPassword('secure-example-password', first)).toBe(true);
    expect(verifyPassword('wrong-password', first)).toBe(false);
  });
  it('authenticates encrypted session content and rejects tampering', () => {
    const key = randomBytes(32).toString('hex');
    const token = seal('access-token', key);
    expect(token).not.toContain('access-token');
    expect(unseal(token, key)).toBe('access-token');
    const bytes = Buffer.from(token, 'base64url');
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
    expect(() => unseal(bytes.toString('base64url'), key)).toThrow();
  });
  it('refuses unsafe production configuration', () => {
    expect(() =>
      assertRuntime({
        DATABASE_URL: 'postgres://example',
        SESSION_KEY: 'a'.repeat(64),
        AUTH_MODE: 'local',
        LOCAL_JWT_SECRET: 'b'.repeat(64),
        NODE_ENV: 'production',
      }),
    ).toThrow(/forbidden/);
  });
  it('requires the production storage and queue adapters', () => {
    expect(() =>
      assertRuntime({
        DATABASE_URL: 'postgres://example',
        SESSION_KEY: 'a'.repeat(64),
        AUTH_MODE: 'cognito',
        COGNITO_ISSUER: 'https://example',
        COGNITO_CLIENT_ID: 'example',
        APP_ORIGIN: 'https://example',
        NODE_ENV: 'production',
      }),
    ).toThrow(/S3/);
  });
});
describe('business input rules', () => {
  it('rejects expiry management without batch tracking', () => {
    expect(
      schemas.products.safeParse({
        name: 'Reagent',
        sku: 'RG-1',
        category: 'REAGENT',
        unit: 'pack',
        tracking: 'QUANTITY',
        expiryManaged: true,
      }).success,
    ).toBe(false);
  });
  it('rejects client attempts to bypass vendor review', () => {
    expect(
      schemas.vendors.safeParse({
        name: 'Vendor',
        type: 'DOMESTIC',
        country: 'IN',
        status: 'APPROVED',
      }).success,
    ).toBe(false);
  });
  it('rejects precision beyond supported quantity units', () => {
    expect(
      purchaseSchema.safeParse({
        vendorId: '11111111-1111-4111-8111-111111111111',
        locationId: '11111111-1111-4111-8111-111111111111',
        currency: 'INR',
        lines: [
          {
            productId: '11111111-1111-4111-8111-111111111111',
            quantity: '1.0001',
            unitPrice: '1.00',
          },
        ],
      }).success,
    ).toBe(false);
  });
});
