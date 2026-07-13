export interface PermitInput {
  expiresAt: Date | null;
  reminderDays: number;
}

export const calculatePermitStatus = (
  permit: PermitInput,
  now: Date = new Date(),
) => {
  const daysToExpiry = permit.expiresAt
    ? Math.ceil(
        (permit.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      )
    : null;

  const isExpired = permit.expiresAt ? permit.expiresAt < now : false;

  const isExpiringSoon =
    daysToExpiry !== null &&
    daysToExpiry <= permit.reminderDays &&
    daysToExpiry > 0;

  return {
    daysToExpiry,
    isExpired,
    isExpiringSoon,
  };
};
