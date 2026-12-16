import { z } from 'zod';

export const directorDatePresets = [
  'today',
  'last_7_days',
  'last_30_days',
  'this_month',
  'last_month',
  'this_quarter',
  'this_year',
  'custom',
] as const;
export type DirectorDatePreset = (typeof directorDatePresets)[number];

export const directorQuerySchema = z
  .object({
    preset: z.enum(directorDatePresets).default('this_month'),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.preset === 'custom' && (!val.from || !val.to)) {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'Select both start and end dates for a custom range.',
      });
    }
    if (val.from && val.to && val.from > val.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'End date must be on or after start date.',
      });
    }
  });

export type DirectorQuery = z.infer<typeof directorQuerySchema>;

export type MetricFreshness = 'period_total' | 'point_in_time' | 'snapshot';

export type DirectorAlertSeverity = 'critical' | 'warning' | 'info';

export type DirectorAlertItem = {
  id: string;
  severity: DirectorAlertSeverity;
  category: string;
  title: string;
  detail: string;
  href: string;
  count?: number;
};

export type DirectorActivityItem = {
  id: string;
  description: string;
  module: string;
  timestamp: string;
  status: string;
  href?: string;
};

export type DirectorExpiryWindowSummary = {
  days: number;
  windowLabel: string;
  batchCount: number;
};

export type PurchaseTrendGranularity = 'day' | 'week' | 'month';

export type PurchaseTrendPoint = {
  bucket: string;
  label: string;
  approvedInr: string;
  receivedInr: string;
  orderCount: number;
};

export type InventoryUnitStock = {
  category: 'INSTRUMENT' | 'SPARE_PART' | 'REAGENT';
  unit: string;
  quantity: string;
  skuCount: number;
};

export type DirectorShellSummary = {
  organizationName: string;
  generatedAt: string;
  range: {
    preset: DirectorDatePreset;
    from: string;
    to: string;
    label: string;
    granularity: PurchaseTrendGranularity;
  };
  expiryThresholdsDays: number[];
  employees: {
    total: number;
    addedInPeriod: number;
    byDepartment: { departmentId: string; departmentName: string; count: number }[];
    categoryBreakdownAvailable: false;
    performanceAvailable: false;
  };
  distributors: {
    total: number;
    addedInPeriod: number;
    ordersAvailable: false;
    salesAvailable: false;
    paymentsAvailable: false;
  };
  sales: {
    moduleAvailable: false;
    catalogProductCounts: {
      instrument: number;
      sparePart: number;
      reagent: number;
    };
  };
  service: {
    moduleAvailable: false;
  };
  finance: {
    currency: 'INR';
    approvedPurchaseOrderInr: string;
    receivedGoodsInr: string;
    approvedOrderCount: number;
    draftOrderCount: number;
    excludedForeignCurrencyOrders: {
      count: number;
      currencies: string[];
    };
    purchaseTrend: PurchaseTrendPoint[];
    salesInrAvailable: false;
    expenseInrAvailable: false;
    investmentInrAvailable: false;
  };
  inventory: {
    importPurchaseInr: string;
    domesticPurchaseInr: string;
    importReceivedInr: string;
    domesticReceivedInr: string;
    onHandByCategoryUnit: InventoryUnitStock[];
    stockedSkuCount: number;
    catalogByCategory: {
      instrument: number;
      sparePart: number;
      reagent: number;
    };
    trackingBreakdown: {
      serialProducts: number;
      batchProducts: number;
      quantityProducts: number;
    };
    expiringBatches: DirectorExpiryWindowSummary[];
    expiredBatchesCount: number;
    lowStockAvailable: false;
    valuationAvailable: false;
  };
  alerts: DirectorAlertItem[];
  recentActivity: DirectorActivityItem[];
};

export type DirectorOverview = DirectorShellSummary;
