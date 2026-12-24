export type PurchasablePlan = 'solo_monthly' | 'solo_yearly' | 'business_monthly' | 'business_quarterly' | 'business_yearly';
export type SubscriptionPlanType = 'trial' | PurchasablePlan;

export interface PlanLimits {
  maxUsers: number;          // admin inclus (1 = Solo, N = Business)
  maxBranches: number;
  allowEmployees: boolean;   // false = Solo, true = Business
  advancedReports: boolean;
  multiBranch: boolean;
  planTier: 'solo' | 'business';
}

type SubscriptionPlanConfig = {
  displayName: string;
  amount: number;
  gracePeriodDays: number;
  durationDays?: number;
  durationMonths?: number;
  limits: PlanLimits;
};

const PLAN_CONFIG: Record<SubscriptionPlanType, SubscriptionPlanConfig> = {
  trial: {
    displayName: 'Essai gratuit',
    amount: 0,
    gracePeriodDays: 3,
    durationDays: 7,
    limits: {
      maxUsers: 1,
      maxBranches: 1,
      allowEmployees: false,
      advancedReports: false,
      multiBranch: false,
      planTier: 'solo',
    },
  },

  // ── Solo ─────────────────────────────────────────────────────────────────────
  solo_monthly: {
    displayName: 'Solo Mensuel',
    amount: 1000,
    gracePeriodDays: 5,
    durationMonths: 1,
    limits: {
      maxUsers: 1,
      maxBranches: 1,
      allowEmployees: false,
      advancedReports: false,
      multiBranch: false,
      planTier: 'solo',
    },
  },
  solo_yearly: {
    displayName: 'Solo Annuel',
    amount: 10000,
    gracePeriodDays: 5,
    durationMonths: 12,
    limits: {
      maxUsers: 1,
      maxBranches: 1,
      allowEmployees: false,
      advancedReports: false,
      multiBranch: false,
      planTier: 'solo',
    },
  },

  // ── Business ─────────────────────────────────────────────────────────────────
  business_monthly: {
    displayName: 'Business Mensuel',
    amount: 5000,
    gracePeriodDays: 5,
    durationMonths: 1,
    limits: {
      maxUsers: 10,
      maxBranches: 5,
      allowEmployees: true,
      advancedReports: true,
      multiBranch: true,
      planTier: 'business',
    },
  },
  business_quarterly: {
    displayName: 'Business Trimestriel',
    amount: 13000,
    gracePeriodDays: 5,
    durationMonths: 3,
    limits: {
      maxUsers: 10,
      maxBranches: 5,
      allowEmployees: true,
      advancedReports: true,
      multiBranch: true,
      planTier: 'business',
    },
  },
  business_yearly: {
    displayName: 'Business Annuel',
    amount: 50000,
    gracePeriodDays: 5,
    durationMonths: 12,
    limits: {
      maxUsers: 10,
      maxBranches: 5,
      allowEmployees: true,
      advancedReports: true,
      multiBranch: true,
      planTier: 'business',
    },
  },
};

export const PURCHASABLE_PLANS: PurchasablePlan[] = [
  'solo_monthly',
  'solo_yearly',
  'business_monthly',
  'business_quarterly',
  'business_yearly',
];

export function getSubscriptionPlanAmount(plan: SubscriptionPlanType): number {
  return PLAN_CONFIG[plan].amount;
}

export function getSubscriptionGracePeriodDays(plan: SubscriptionPlanType): number {
  return PLAN_CONFIG[plan].gracePeriodDays;
}

export function getSubscriptionPlanLimits(plan: SubscriptionPlanType): PlanLimits {
  return PLAN_CONFIG[plan].limits;
}

export function getSubscriptionPlanDisplayName(plan: SubscriptionPlanType): string {
  return PLAN_CONFIG[plan].displayName;
}

export function getSubscriptionPeriodEnd(
  plan: SubscriptionPlanType,
  startDate: Date = new Date(),
): Date {
  const config = PLAN_CONFIG[plan];
  const endDate = new Date(startDate);

  if (config.durationDays) {
    endDate.setDate(endDate.getDate() + config.durationDays);
    return endDate;
  }

  if (config.durationMonths) {
    endDate.setMonth(endDate.getMonth() + config.durationMonths);
    return endDate;
  }

  throw new Error(`Aucune duree configuree pour le plan ${plan}`);
}
