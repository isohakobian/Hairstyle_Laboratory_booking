export const LOYALTY_VISITS_PER_REWARD = 5;
export const LOYALTY_REWARD_AMOUNT_AMD = 10_000;
export const LOYALTY_REWARD_VALID_DAYS = 30;
export const LOYALTY_REWARD_WARNING_DAYS_BEFORE_EXPIRY = 7;

export type LoyaltyVisitDate = string | Date;
export type LoyaltyRedemptionDate = { redeemedAt: string | Date; rewardEarnedAt?: string | Date | null };

function toDate(value: LoyaltyVisitDate | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value) : new Date(`${value}T12:00:00+04:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function getLoyaltyRewardState(
  visitDates: LoyaltyVisitDate[],
  redemptions: LoyaltyRedemptionDate[],
  now = new Date(),
) {
  const visits = visitDates.map(toDate).filter((date): date is Date => Boolean(date)).sort((a, b) => a.getTime() - b.getTime());
  const earnedRewards = Array.from({ length: Math.floor(visits.length / LOYALTY_VISITS_PER_REWARD) }, (_, index) => {
    const earnedAt = visits[(index + 1) * LOYALTY_VISITS_PER_REWARD - 1]!;
    return { index, earnedAt, expiresAt: addDays(earnedAt, LOYALTY_REWARD_VALID_DAYS) };
  });
  const sortedRedemptions = redemptions.map(redemption => ({ ...redemption, redeemedDate: toDate(redemption.redeemedAt) }))
    .filter((redemption): redemption is typeof redemption & { redeemedDate: Date } => Boolean(redemption.redeemedDate))
    .sort((a, b) => a.redeemedDate.getTime() - b.redeemedDate.getTime());
  const consumed = new Set<number>();
  for (const redemption of sortedRedemptions) {
    const explicitEarnedAt = toDate(redemption.rewardEarnedAt ?? undefined)?.getTime();
    const matching = earnedRewards.find(reward => !consumed.has(reward.index) && explicitEarnedAt !== undefined && reward.earnedAt.getTime() === explicitEarnedAt)
      ?? earnedRewards.find(reward => !consumed.has(reward.index));
    if (matching) consumed.add(matching.index);
  }
  const activeRewards = earnedRewards.filter(reward => !consumed.has(reward.index) && reward.expiresAt.getTime() > now.getTime());
  const expiringSoon = activeRewards.filter(reward => {
    const daysUntilExpiry = Math.ceil((reward.expiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    return daysUntilExpiry <= LOYALTY_REWARD_WARNING_DAYS_BEFORE_EXPIRY && daysUntilExpiry > 0;
  });
  return {
    earnedRewards,
    activeRewards,
    expiringSoon,
    rewardsAvailable: activeRewards.length,
    nextExpiry: activeRewards[0]?.expiresAt ?? null,
  };
}
