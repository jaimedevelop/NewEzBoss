import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { attachEstimateActionMotion } from './estimateActionMotion';
import './estimateActionStrip.css';

interface EstimateActionStripProps {
  leading: ReactNode;
  trailing: ReactNode;
  actionKey: string;
}

export function EstimateActionStrip({ leading, trailing, actionKey }: EstimateActionStripProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (ref.current) return attachEstimateActionMotion(ref.current);
  }, [actionKey]);

  return (
    <div className="estimate-action-strip" ref={ref} role="group" aria-label="Estimate actions">
      <div className="estimate-action-group">{leading}</div>
      <div className="estimate-action-group">{trailing}</div>
    </div>
  );
}

export function EstimateActionLabel({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="estimate-action-label">
      <span className="estimate-action-label-text">{children}</span>
    </span>
  );
}
