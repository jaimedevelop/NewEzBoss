// Both saved browser transactions and server documents share this immutable UUID.
export function receiptNumber(requestId: string) {
  const id = requestId.replace(/-/g, '').toUpperCase();
  return 'POS-' + (id.length === 32 ? id.slice(0, 8) + id.slice(-8) : id);
}
