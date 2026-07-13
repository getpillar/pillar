export interface RoutingRule {
  specSection: string;
  assigneeId: string;
  defaultBallInCourt: string;
}

/**
 * Resolves the assignee for an RFI based on its spec section.
 * Uses prefix matching (e.g. "03" matches "03 30 00").
 * Returns the most specific (longest) match.
 */
export function resolveAssignee<T extends RoutingRule>(
  specSection: string | undefined | null,
  rules: T[],
): T | null {
  if (!specSection) return null;

  let bestMatch: T | null = null;
  let bestMatchLength = 0;

  for (const rule of rules) {
    if (specSection.startsWith(rule.specSection)) {
      if (rule.specSection.length > bestMatchLength) {
        bestMatch = rule;
        bestMatchLength = rule.specSection.length;
      }
    }
  }

  return bestMatch;
}
