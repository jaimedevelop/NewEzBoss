import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PurchaseOrderWithId } from '../../../services/purchasing';

export default function PurchaseOrderAssociation({ order, projectId = order.linkedProjectId, onNavigate }: {
  order: PurchaseOrderWithId;
  projectId?: string | null;
  onNavigate?: () => void;
}) {
  const linkClass = 'inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 hover:underline';
  if (projectId) {
    const label = order.projectNumber || 'Project';
    return <Link to={`/projects/${encodeURIComponent(projectId)}`} className={linkClass}
      title={order.projectName || undefined}
      aria-label={order.projectName ? `${label} · ${order.projectName}` : undefined}
      onClick={event => { event.stopPropagation(); onNavigate?.(); }}>
      {label}<ExternalLink className="size-3" aria-hidden="true" />
    </Link>;
  }
  if (order.estimateId) {
    return <Link to={`/estimates/${encodeURIComponent(order.estimateId)}`} className={linkClass}
      onClick={event => { event.stopPropagation(); onNavigate?.(); }}>
      {order.estimateNumber}<ExternalLink className="size-3" aria-hidden="true" />
    </Link>;
  }
  return <span className="text-sm text-gray-500">{order.workOrderId ? 'Work order' : 'Unlinked'}</span>;
}
