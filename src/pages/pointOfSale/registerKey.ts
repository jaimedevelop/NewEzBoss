export function registerKey(userId?: string, membershipId?: string | null) {
  return `ezboss.pos.v1:${userId ?? ''}:${membershipId ?? ''}`;
}
