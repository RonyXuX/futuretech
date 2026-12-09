/** GET /api/admin/reports/sales (backend SalesReportDto). Money in dollars, percentages with 1 decimal. */
export interface SalesReport {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  current: ReportSummary;
  previous: ReportSummary;
  losses: ReportLosses;
  categories: ReportCategory[];
  topProducts: ReportProduct[];
  lowMarginBestSellers: ReportProduct[];
  unsold: UnsoldProduct[];
  unsoldStockValue: number;
  trendBucket: 'DAY' | 'WEEK';
  trend: TrendPoint[];
  insights: string[];
}

/** netRevenue = what customers paid; grossProfit = netRevenue - costOfGoods; marginPercent null = nothing sold. */
export interface ReportSummary {
  orders: number;
  unitsSold: number;
  salesRevenue: number;
  pointsDiscounts: number;
  netRevenue: number;
  costOfGoods: number;
  grossProfit: number;
  marginPercent: number | null;
  averageOrderValue: number;
}

export interface ReportLosses {
  pointsDiscounts: number;
  cancelledOrders: number;
  cancelledRevenue: number;
  belowCostProducts: number;
  belowCostLoss: number;
  pointsOwed: number;
  pointsOwedValue: number;
}

export interface ReportCategory {
  category: string;
  unitsSold: number;
  revenue: number;
  profit: number;
  marginPercent: number | null;
  revenueShare: number;
  profitShare: number;
}

export interface ReportProduct {
  productId: number;
  sku: string;
  name: string;
  category: string;
  unitsSold: number;
  revenue: number;
  profit: number;
  marginPercent: number | null;
}

export interface UnsoldProduct {
  productId: number;
  sku: string;
  name: string;
  stock: number;
  stockValue: number;
}

/** One day, or one week starting on Monday. */
export interface TrendPoint {
  start: string;
  orders: number;
  revenue: number;
  profit: number;
}
