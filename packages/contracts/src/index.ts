import { z } from 'zod';

export const permissions = [
  'workspace.read',
  'users.manage',
  'masters.read',
  'masters.write',
  'vendors.review',
  'purchases.write',
  'purchases.approve',
  'inventory.write',
  'audit.read',
  'documents.read',
  'documents.write',
  'director.read',
] as const;
export type Permission = (typeof permissions)[number];
export const operationalPermissions = permissions.filter((p) => p !== 'director.read');
export const roleCodes = ['admin', 'reviewer', 'operator', 'auditor', 'director'] as const;
export type RoleCode = (typeof roleCodes)[number];
export type Actor = {
  id: string;
  orgId: string;
  name: string;
  email: string;
  permissions: string[];
  roles: string[];
};
export const loginSchema = z
  .object({ email: z.email().max(254), password: z.string().min(1).max(200) })
  .strict();
const name = z.string().trim().min(2).max(120);
const optionalText = z.string().trim().max(500).default('');
export const schemas = {
  departments: z.object({ name, description: optionalText }).strict(),
  locations: z
    .object({ name, code: z.string().trim().min(2).max(20).toUpperCase(), address: optionalText })
    .strict(),
  vendors: z
    .object({
      name,
      type: z.enum(['DOMESTIC', 'OVERSEAS']),
      country: z
        .string()
        .trim()
        .regex(/^[a-zA-Z]{2}$/)
        .toUpperCase(),
      email: z.union([z.email(), z.literal('')]).default(''),
      phone: z.string().trim().max(30).default(''),
      address: optionalText,
      paymentTerms: z.string().trim().max(200).default(''),
    })
    .strict(),
  products: z
    .object({
      name,
      sku: z.string().trim().min(2).max(50).toUpperCase(),
      category: z.enum(['INSTRUMENT', 'SPARE_PART', 'REAGENT']),
      brand: z.string().trim().max(100).default(''),
      unit: z.string().trim().min(1).max(20),
      tracking: z.enum(['SERIAL', 'BATCH', 'QUANTITY']),
      expiryManaged: z.boolean().default(false),
    })
    .strict()
    .superRefine((value, ctx) => {
      if (value.expiryManaged && value.tracking !== 'BATCH')
        ctx.addIssue({
          code: 'custom',
          path: ['tracking'],
          message: 'Expiry-managed products must use batch tracking.',
        });
    }),
  customers: z
    .object({
      name,
      email: z.union([z.email(), z.literal('')]).default(''),
      phone: z.string().trim().max(30).default(''),
      address: optionalText,
      isDistributor: z.boolean().default(false),
    })
    .strict(),
  employees: z
    .object({
      name,
      email: z.email().max(254),
      departmentId: z.uuid(),
      territory: z.string().trim().max(100).default(''),
      responsibilities: optionalText,
    })
    .strict(),
} as const;
export type MasterKind = keyof typeof schemas;
export const masterKindSchema = z.enum([
  'departments',
  'locations',
  'vendors',
  'products',
  'customers',
  'employees',
]);
export const purchaseSchema = z
  .object({
    vendorId: z.uuid(),
    locationId: z.uuid(),
    currency: z.literal('INR'),
    notes: optionalText,
    lines: z
      .array(
        z
          .object({
            productId: z.uuid(),
            quantity: z.string().regex(/^\d{1,15}(\.\d{1,3})?$/),
            unitPrice: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();
export const receiveSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: z.uuid(),
            quantity: z.string().regex(/^\d{1,15}(\.\d{1,3})?$/),
            serials: z.array(z.string().trim().min(1).max(100)).max(500).default([]),
            batch: z.string().trim().max(100).default(''),
            expiry: z.iso.date().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();
export const mutationSchema = z.object({ version: z.number().int().positive() }).strict();
export const reviewSchema = z
  .object({
    version: z.number().int().positive(),
    decision: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export const moduleRoadmap = [
  {
    name: 'Platform foundation',
    phase: 1,
    description: 'Identity, permissions, audit, sessions and jobs',
  },
  {
    name: 'Shared business records',
    phase: 2,
    description: 'Teams, vendors, products, customers and locations',
  },
  {
    name: 'Purchasing and inventory',
    phase: 3,
    description: 'Orders, receipt posting, stock and traceability',
  },
  {
    name: 'Sales and finance',
    phase: 4,
    description: 'Quotes, dispatch, invoices and collections',
  },
  {
    name: 'Service operations',
    phase: 5,
    description: 'Installed equipment, tickets and engineer visits',
  },
  { name: 'Projects and marketing', phase: 6, description: 'Milestones, campaigns and cost links' },
  {
    name: 'Investors and portals',
    phase: 7,
    description: 'Investment records and restricted external access',
  },
  {
    name: 'Director insights',
    phase: 8,
    description: 'Reconciled KPIs and optional AI assistance',
  },
] as const;

export * from './director.ts';
