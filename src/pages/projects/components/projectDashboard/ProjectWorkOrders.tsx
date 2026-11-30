import { useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, estimatesApiRequest } from '../../../../services/estimates/estimatesApi';
import { Alert } from '../../../../mainComponents/ui/Alert';
import { EzBossLoader } from '../../../../mainComponents/ui/EzBossLoader';
import { getWorkOrderStatusColor, getWorkOrderStatusLabel } from '../../../workOrders/workOrderStatus';
import { ProjectRecordsTable } from './ProjectRecordsTable';
import type { WorkOrder, WorkOrderStatus } from '../../../../services/workOrders/workOrders.types';

const statuses: WorkOrderStatus[] = ['pending', 'in-progress', 'review', 'revisions', 'completed', 'cancelled'];

export default function ProjectWorkOrders({ projectId }: { projectId: string }) {
    const navigate = useNavigate();
    const [status, setStatus] = useState('');
    const [rows, setRows] = useState<WorkOrder[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        setRows(null);
        setError(null);
        void estimatesApiRequest<WorkOrder[]>(`/work-orders?${new URLSearchParams({ projectId })}`, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setRows(data); })
            .catch(error => {
                if (controller.signal.aborted) return;
                setError(error instanceof ApiError && error.status === 403
                    ? 'You do not have access to work orders in this company.' : 'Work orders could not be loaded.');
            });
        return () => controller.abort();
    }, [projectId, revision]);

    if (error) {
        return (
            <div role="alert">
                <Alert type="error">
                    {error}{' '}
                    <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button>
                </Alert>
            </div>
        );
    }

    if (rows === null) {
        return (
            <div role="status" className="flex items-center justify-center h-64">
                <span className="sr-only">Loading work orders…</span>
                <EzBossLoader className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600" />
            </div>
        );
    }

    const visibleRows = rows.filter((order): order is WorkOrder & { id: string } =>
        Boolean(order.id) && (!status || order.status === status));

    return (
        <section aria-label="Work orders" className="space-y-4">
            <h2 className="text-xl font-bold text-gray-900">Work Orders</h2>
            <label className="flex items-center gap-2 text-sm">
                Status
                <select className="border border-gray-200 rounded-lg p-2" value={status}
                    onChange={event => setStatus(event.target.value)}>
                    <option value="">All work orders</option>
                    {statuses.map(value => <option key={value} value={value}>{getWorkOrderStatusLabel(value)}</option>)}
                </select>
            </label>
            {visibleRows.length === 0 ? (
                <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <ClipboardList className="w-8 h-8 text-gray-400" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-medium text-gray-900 mb-2">
                        {status ? 'No work orders match this status' : 'No Work Orders Yet'}
                    </h3>
                    {!status && <p className="text-gray-500">Work orders associated with this project will appear here.</p>}
                </div>
            ) : (
                <ProjectRecordsTable columns={['Work Order #', 'Customer', 'Date', 'Estimate', 'Status']}>
                    {visibleRows.map(order => {
                        const path = `/work-orders/${encodeURIComponent(order.id)}`;
                        return (
                            <tr key={order.id} className="hover:bg-gray-50 cursor-pointer transition-colors"
                                onClick={() => navigate(path)}>
                                <td className="px-6 py-4 whitespace-nowrap">
                                    <div className="flex items-center gap-2">
                                        <ClipboardList className="w-4 h-4 text-orange-500" aria-hidden="true" />
                                        <Link to={path} onClick={event => event.stopPropagation()}
                                            className="text-sm font-medium text-orange-600 hover:text-orange-800 hover:underline">
                                            {order.woNumber}
                                        </Link>
                                    </div>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{order.customerName}</td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    {order.createdAt ? new Date(order.createdAt).toLocaleDateString() : 'N/A'}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{order.estimateNumber || '—'}</td>
                                <td className="px-6 py-4 whitespace-nowrap">
                                    <span className={`px-3 py-1 text-xs font-medium rounded-full border ${getWorkOrderStatusColor(order.status)}`}>
                                        {getWorkOrderStatusLabel(order.status)}
                                    </span>
                                </td>
                            </tr>
                        );
                    })}
                </ProjectRecordsTable>
            )}
        </section>
    );
}
