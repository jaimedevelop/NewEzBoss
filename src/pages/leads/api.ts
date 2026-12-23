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
export type LeadSummary = Pick<Lead, 'id' | 'version' | 'status' | 'leadDate' | 'leadName' |
  'customerName' | 'customerEmail' | 'customerPhone' | 'source' | 'relationship' | 'estimateId' | 'unavailable'>;
export const loadLeads = (filters: Record<string,string>, page: number, byName: boolean) => {
  const query = new URLSearchParams({page: String(page + 1), sort: byName ? 'name' : 'date'});
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return estimatesApiRequest<{ items: LeadSummary[]; total: number; catalog: Catalog }>('/leads?' + query);
};
export const loadLead = (id: string) => {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return Promise.reject(new Error('Invalid lead ID'));
  return estimatesApiRequest<Lead>('/leads/' + id);
};
export const mutate = <T>(path: string, method: string, data: unknown) =>
  estimatesApiRequest<T>('/leads/' + path, {
    method,
    body: JSON.stringify(data),
  });
