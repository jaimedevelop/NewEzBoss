type MaterialPricingEntry = {
  name: string;
  quantity: number | string;
  pricePerUnit: number | string;
};

export function laborMaterialSubtotal(entries: readonly MaterialPricingEntry[] = []): number {
  return entries.reduce((subtotal, entry) => {
    const quantity = Number(entry.quantity);
    const unitPrice = Number(entry.pricePerUnit);
    const amount = quantity * unitPrice;
    return entry.name.trim() && quantity >= 0 && unitPrice >= 0 && Number.isFinite(amount)
      ? subtotal + amount
      : subtotal;
  }, 0);
}
