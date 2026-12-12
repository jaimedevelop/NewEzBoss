import { useEffect, useState } from 'react';
import { changed, purchasingRequest } from '../../../services/purchasing/purchasing.api';
import type { PurchaseOrderWithId } from '../../../services/purchasing';

type Target = { id: string; field: 'projectId' | 'estimateId'; name: string };

export function PurchaseOrderOwnershipPicker({ value, onChange, projectsOnly = false }: {
  value?: Target;
  onChange: (target?: Target) => void;
  projectsOnly?: boolean;
}) {
  const [targets, setTargets] = useState<Target[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    purchasingRequest<Target[]>('/purchase-orders/references/ownership')
      .then(rows => { if (active) setTargets(rows); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);
  const key = (target: Target) => `${target.field}:${target.id}`;
  return <label className="block text-sm font-medium">
    {projectsOnly ? 'Link to Project' : 'Project or Estimate'}
    <select className="mt-1 block w-full rounded border p-2" value={value ? key(value) : ''}
      onChange={event => onChange(targets.find(target => key(target) === event.target.value))}>
      <option value="">Choose {projectsOnly ? 'a project' : 'a project or estimate'}</option>
      {targets.filter(target => !projectsOnly || target.field === 'projectId').map(target =>
        <option key={key(target)} value={key(target)}>
          {target.field === 'projectId' ? 'Project' : 'Estimate'} · {target.name}
        </option>
      )}
    </select>
    {error && <span role="alert">{error}</span>}
  </label>;
}

export default function PurchaseOrderOwnership({ order, onSaved }: {
  order: PurchaseOrderWithId;
  onSaved: () => Promise<void>;
}) {
  const [target, setTarget] = useState<Target>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <fieldset disabled={busy} className="space-y-2 border-b px-6 py-3">
    <PurchaseOrderOwnershipPicker value={target} onChange={setTarget} />
    <button type="button" disabled={!target || busy} className="rounded border px-3 py-1 disabled:opacity-50"
      onClick={async () => {
        if (!target) return;
        setBusy(true);
        setError('');
        try {
          await purchasingRequest(`/purchase-orders/${encodeURIComponent(order.id)}/ownership`, {
            method: 'POST',
            body: JSON.stringify({ [target.field]: target.id, version: order.version }),
          });
          await onSaved();
          changed();
        } catch (error) {
          setError(error instanceof Error ? error.message : 'Could not link purchase order');
        } finally {
          setBusy(false);
        }
      }}>Link purchase order</button>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
