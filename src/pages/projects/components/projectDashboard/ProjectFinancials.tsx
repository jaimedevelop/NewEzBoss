import { useEffect, useState } from 'react';
import { ApiError, clientsApiRequest } from '../../../../services/clients/clientsApi';

type Money = { amount: number; currency: string };
type Financials = {
    available: boolean;
    estimatedMaterials: number | null;
    unpricedEstimateLines: number;
    documentedTotals: Money[];
    costs: (Money & { category: string })[];
    receipts: (Money & { id: string; date: string; name: string; category: string; orderNumber: string })[];
    unpricedReceipts: number;
    dailyLabor: { date: string; hours: number; amount: number | null; unpriced: number }[];
};

function money(amount: number, currency = 'USD') {
    return /^[A-Z]{3}$/.test(currency)
        ? new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)
        : `${amount.toFixed(2)} ${currency}`;
}

export default function ProjectFinancials({ projectId }: { projectId: string }) {
    const [data, setData] = useState<Financials>();
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        setError(undefined);
        clientsApiRequest<Financials>(`/projects/${encodeURIComponent(projectId)}/financials`, { signal: controller.signal })
            .then(result => { if (!controller.signal.aborted) setData(result); })
            .catch(reason => {
                if (!controller.signal.aborted) setError(reason instanceof ApiError && reason.status === 403
                    ? 'You don’t have permission to view project financials.'
                    : 'Could not load project financials.');
            });
        return () => controller.abort();
    }, [projectId, attempt]);

    if (error) return <div role="alert">{error} <button className="underline" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>;
    if (!data) return <p role="status">Loading financials…</p>;

    return (
        <div className="space-y-6">
            {!data.available && <p>The linked estimates have no usable cost values.</p>}
            {data.available && data.estimatedMaterials === null && !data.documentedTotals.length &&
                <p>No priced receipts or labor costs have been recorded for this project.</p>}
            {(data.estimatedMaterials !== null || data.documentedTotals.length > 0) && (
                <section aria-label="Cost summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {data.estimatedMaterials !== null && <div className="rounded-lg border p-4">
                        <h3 className="text-sm text-gray-600">Estimated materials</h3>
                        <p className="text-xl font-semibold">{money(data.estimatedMaterials)}</p>
                        <p className="text-sm text-gray-600">Linked estimate quantities at current catalog cost</p>
                    </div>}
                    {data.documentedTotals.map(total => <div className="rounded-lg border p-4" key={total.currency}>
                        <h3 className="text-sm text-gray-600">Known cost · {total.currency}</h3>
                        <p className="text-xl font-semibold">{money(total.amount, total.currency)}</p>
                        <p className="text-sm text-gray-600">Priced receipts and recorded labor</p>
                    </div>)}
                </section>
            )}
            {data.unpricedEstimateLines > 0 && <p className="text-sm text-gray-600">
                {data.unpricedEstimateLines} linked estimate line(s) have no usable estimated cost.
            </p>}
            {data.costs.length > 0 && <section className="space-y-3">
                <h3 className="font-semibold">Documented cost by category</h3>
                {data.documentedTotals.map(({ currency }) => {
                    const costs = data.costs.filter(cost => cost.currency === currency);
                    const max = Math.max(1, ...costs.map(cost => cost.amount));
                    return <div key={currency} className="space-y-2 rounded-lg border p-4">
                        {costs.map(cost => <div key={cost.category}>
                            <div className="flex justify-between gap-2 text-sm">
                                <span>{cost.category}</span><span>{money(cost.amount, currency)}</span>
                            </div>
                            <div aria-hidden="true" className="mt-1 h-2 rounded bg-gray-100">
                                <div className="h-full rounded bg-orange-600" style={{ width: `${cost.amount / max * 100}%` }} />
                            </div>
                        </div>)}
                    </div>;
                })}
            </section>}
            {data.dailyLabor.length > 0 && <section className="space-y-3">
                <h3 className="font-semibold">Daily labor cost</h3>
                <p className="text-sm text-gray-600">Closed workdays at the current hourly rate from linked estimate labor items.</p>
                <ul className="divide-y rounded-lg border">
                    {data.dailyLabor.map(day => <li key={day.date} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
                        <span><time dateTime={day.date}>{day.date}</time> · {day.hours.toFixed(2)} hr</span>
                        <span>{day.amount === null ? 'Cost unavailable' : money(day.amount)}
                            {day.unpriced > 0 && ` · ${day.unpriced} workday(s) without a clear rate`}</span>
                    </li>)}
                </ul>
            </section>}
            {(data.receipts.length > 0 || data.unpricedReceipts > 0) && <section className="space-y-3">
                <h3 className="font-semibold">Purchase receipt timeline</h3>
                {data.unpricedReceipts > 0 && <p className="text-sm text-gray-600">{data.unpricedReceipts} receipt(s) have no recorded price.</p>}
                {data.receipts.length > 0 && <ul className="divide-y rounded-lg border">
                    {data.receipts.map(receipt => <li key={receipt.id} className="flex justify-between gap-2 p-3 text-sm">
                        <div className="min-w-0 break-words">
                            <div>{receipt.name}</div>
                            <div className="text-gray-600">{receipt.date.slice(0, 10)} · {receipt.orderNumber} · {receipt.category}</div>
                        </div>
                        <span className="shrink-0">{money(receipt.amount, receipt.currency)}</span>
                    </li>)}
                </ul>}
            </section>}
        </div>
    );
}
