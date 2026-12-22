import { estimatesApiRequest } from '../../services/estimates/estimatesApi';

export function newLead() {
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    version: 0,
    status: 'pending',
    leadDate: new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10),
    leadName: '',
    customerName: '',
    customerId: '',
    customerPhone: '',
    customerEmail: '',
    source: '',
    relationship: '',
    referrer: '',
    detail: '',
    jobDescription: '',
    notes: '',
    serviceAddress: '',
    serviceAddress2: '',
    serviceCity: '',
    serviceState: '',
    serviceZipCode: '',
  };
}
export type Lead = ReturnType<typeof newLead> & {
  estimateId?: number;
  unavailable?: boolean;
};
export type Catalog = { source: string[]; relationship: string[] };
export const loadLeads = () =>
  estimatesApiRequest<{ items: Lead[]; catalog: Catalog }>('/leads');
export const mutate = <T>(path: string, method: string, data: unknown) =>
  estimatesApiRequest<T>('/leads/' + path, {
    method,
    body: JSON.stringify(data),
  });
