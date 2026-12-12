import { ExternalLink } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { PurchaseOrderWithId } from '../../../services/purchasing';

export default function PurchaseOrderAssociation({ order, projectId = order.linkedProjectId, onNavigate }: {
  order: PurchaseOrderWithId;
  projectId?: string | null;
  onNavigate?: () => void;
}) {
  const [previewStyle, setPreviewStyle] = useState<CSSProperties>();

  useEffect(() => {
    if (!previewStyle) return;
    const dismiss = () => setPreviewStyle(undefined);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [previewStyle]);

  function showProjectName(link: HTMLAnchorElement) {
    if (!order.projectName) return;
    const { left, top, bottom } = link.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 16);
    const horizontal = Math.min(Math.max(8, left), window.innerWidth - width - 8);
    const spaceBelow = window.innerHeight - bottom;
    setPreviewStyle(spaceBelow >= 96 || spaceBelow >= top
      ? { left: horizontal, top: bottom, width }
      : { left: horizontal, bottom: window.innerHeight - top, width });
  }

  const linkClass = 'inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 hover:underline';
  if (projectId) {
    const label = order.projectNumber || 'Project';
    return <>
      <Link to={`/projects/${encodeURIComponent(projectId)}`}
        className={`${linkClass} rounded transition-colors hover:bg-orange-50 focus-visible:bg-orange-50 focus-visible:outline-orange-600`}
        aria-label={order.projectName ? `${label} · ${order.projectName}` : undefined}
        onMouseEnter={event => showProjectName(event.currentTarget)}
        onMouseLeave={event => { if (!event.currentTarget.matches(':focus-visible')) setPreviewStyle(undefined); }}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) showProjectName(event.currentTarget); }}
        onBlur={() => setPreviewStyle(undefined)}
        onKeyDown={event => { if (event.key === 'Escape') setPreviewStyle(undefined); }}
        onClick={event => { event.stopPropagation(); onNavigate?.(); }}>
        {label}<ExternalLink className="size-3" aria-hidden="true" />
      </Link>
      {previewStyle && order.projectName && createPortal(
        <dl aria-hidden="true" style={previewStyle}
          className="pointer-events-none fixed z-[60] whitespace-normal rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-lg">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <dt className="shrink-0 text-gray-500">Project name</dt>
            <dd className="max-w-full text-gray-900 [overflow-wrap:anywhere]">{order.projectName}</dd>
          </div>
        </dl>,
        document.body
      )}
    </>;
  }
  if (order.estimateId) {
    return <Link to={`/estimates/${encodeURIComponent(order.estimateId)}`} className={linkClass}
      onClick={event => { event.stopPropagation(); onNavigate?.(); }}>
      {order.estimateNumber}<ExternalLink className="size-3" aria-hidden="true" />
    </Link>;
  }
  return <span className="text-sm text-gray-500">{order.workOrderId ? 'Work order' : 'Unlinked'}</span>;
}
