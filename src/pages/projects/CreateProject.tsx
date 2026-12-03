import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuthContext } from '../../contexts/AuthContext';
import { clientsApiRequest } from '../../services/clients/clientsApi';
import { createProject, type ServiceAddress } from '../../services/projects';

type Option = { id: string; name: string };
type LocationOption = { location: Partial<Record<keyof ServiceAddress, string | null>> };
type EstimateOption = LocationOption & { id: string; estimateNumber: string; clientId: string; clientName: string };
type Options = { clients: (Option & LocationOption)[]; workers: Option[]; estimates: EstimateOption[] };

const addressFields = [
    ['address', 'Street address'], ['address2', 'Apt or suite'], ['city', 'City'], ['state', 'State'], ['zipCode', 'ZIP code'],
] as const;

function siteFrom(location?: LocationOption['location']): ServiceAddress {
    return {
        address: location?.address ?? '', address2: location?.address2 ?? '',
        city: location?.city ?? '', state: location?.state ?? '', zipCode: location?.zipCode ?? '',
    };
}

const fieldClass = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2';
const primaryClass = 'rounded-lg bg-orange-700 px-4 py-2 font-semibold text-white disabled:opacity-50';
const secondaryClass = 'rounded-lg border border-gray-300 px-4 py-2 font-medium disabled:opacity-50';
const titles = ['Add existing estimates', 'Add workers and locations', 'Project details'];

export default function CreateProject() {
    const { currentUser, canPerform } = useAuthContext();
    const navigate = useNavigate();
    const route = useLocation();
    const [requestId] = useState(() => crypto.randomUUID());
    const [step, setStep] = useState(0);
    const [attempt, setAttempt] = useState(0);
    const [options, setOptions] = useState<Options>();
    const [loadError, setLoadError] = useState('');
    const [saveError, setSaveError] = useState('');
    const [busy, setBusy] = useState(false);
    const submitting = useRef(false);
    const heading = useRef<HTMLHeadingElement>(null);
    const [search, setSearch] = useState('');
    const [estimateIds, setEstimateIds] = useState<string[]>([]);
    const [workerIds, setWorkerIds] = useState<string[]>([]);
    const [clientId, setClientId] = useState('');
    const [locations, setLocations] = useState([siteFrom()]);
    const [details, setDetails] = useState({ name: '', startDate: '', estimatedEndDate: '', budget: '', description: '' });
    const canCreate = canPerform('write:projects');

    useEffect(() => {
        if (!canCreate) return;
        const controller = new AbortController();
        setLoadError('');
        clientsApiRequest<Options>('/projects/creation-options', { signal: controller.signal })
            .then(data => {
                if (controller.signal.aborted) return;
                setOptions(data);
                setEstimateIds(ids => ids.filter(id => data.estimates.some(estimate => estimate.id === id)));
                setWorkerIds(ids => ids.filter(id => data.workers.some(worker => worker.id === id)));
            })
            .catch(() => {
                if (!controller.signal.aborted) setLoadError('Project options could not be loaded.');
            });
        return () => controller.abort();
    }, [attempt, canCreate]);

    useEffect(() => { heading.current?.focus(); }, [step]);

    if (!canCreate) return <Navigate to="/projects" replace state={route.state} />;

    const selected = estimateIds.map(id => options?.estimates.find(estimate => estimate.id === id))
        .filter((estimate): estimate is EstimateOption => estimate !== undefined);
    const estimateClientId = selected[0]?.clientId;
    const matches = options?.estimates.filter(estimate =>
        `${estimate.estimateNumber} ${estimate.clientName}`.toLowerCase().includes(search.trim().toLowerCase())) ?? [];

    function toggle(ids: string[], id: string) {
        return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
    }

    function selectClient(id: string, preferredLocation?: LocationOption['location']) {
        setClientId(id);
        const clientSite = siteFrom(options?.clients.find(client => client.id === id)?.location);
        const estimateSite = siteFrom(preferredLocation);
        setLocations(current => [estimateSite.address ? estimateSite : clientSite, ...current.slice(1)]);
    }

    function continueFromEstimates(skip: boolean) {
        if (skip) setEstimateIds([]);
        else if (estimateClientId && clientId !== estimateClientId) selectClient(estimateClientId, selected[0].location);
        setStep(1);
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaveError('');
        if (step === 0) {
            if (selected.length) continueFromEstimates(false);
            return;
        }
        if (step === 1) {
            if (!clientId || locations.some(site => addressFields.some(([key]) => key !== 'address2' && !site[key]?.trim()))) {
                setSaveError('Select a client and complete each location.');
                return;
            }
            setStep(2);
            return;
        }
        if (!currentUser?.uid || submitting.current) return;
        if (!details.name.trim() || details.estimatedEndDate < details.startDate) {
            setSaveError('Enter a project name and an end date on or after the start date.');
            return;
        }
        submitting.current = true;
        setBusy(true);
        const budget = Number(details.budget);
        const [serviceAddress, ...additionalLocations] = locations;
        try {
            const result = await createProject({
                userId: currentUser.uid, clientId, clientName: options?.clients.find(client => client.id === clientId)?.name ?? '',
                serviceAddress, additionalLocations, name: details.name.trim(), description: details.description,
                startDate: details.startDate, estimatedEndDate: details.estimatedEndDate, status: 'planning',
                originalBudget: budget, currentBudget: budget, actualCost: 0, profitMargin: 0, completionPercentage: 0,
                phases: [], assignedEmployees: workerIds, estimateIds: [], changeOrderIds: [], workOrderIds: [],
                purchaseOrderIds: [], tags: [],
            }, requestId, estimateIds);
            if (!result.success || !result.data) throw result.error ?? new Error('Project could not be created.');
            navigate(`/projects/${encodeURIComponent(result.data)}`, { replace: true, state: {
                projectList: route.state?.projectList && { ...route.state.projectList, page: 1, archived: false },
            } });
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : 'Project could not be created.');
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    }

    return (
        <div className="mx-auto max-w-3xl space-y-5 px-2 pb-6 sm:px-4">
            <button
                type="button"
                disabled={busy}
                onClick={() => navigate('/projects', { replace: true, state: route.state })}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
                <span aria-hidden="true">← </span>Back to Projects
            </button>
            <header>
                <h1 className="text-2xl font-bold text-gray-900">New project</h1>
                <p className="mt-1 text-sm text-gray-600">Step {step + 1} of {titles.length}</p>
            </header>
            <form onSubmit={submit} className="space-y-5 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
                <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">{titles[step]}</h2>
                {saveError && <p role="alert" className="text-red-700">{saveError}</p>}
                {loadError && <div role="alert" className="text-red-700">{loadError} <button type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>}
                {!options && !loadError && <p role="status">Loading project options…</p>}
                {options && step === 0 && <>
                    <label className="block space-y-1">Search estimates
                        <input className={fieldClass} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Estimate number or client" />
                    </label>
                    <p aria-live="polite" className="text-sm text-gray-600">{estimateIds.length} selected · Select estimates for the same client.</p>
                    <div className="max-h-80 divide-y divide-gray-200 overflow-y-auto">
                        {matches.map(estimate => (
                            <label key={estimate.id} className="flex items-center gap-3 py-3">
                                <input type="checkbox" checked={estimateIds.includes(estimate.id)}
                                    disabled={!!estimateClientId && estimateClientId !== estimate.clientId}
                                    onChange={() => setEstimateIds(toggle(estimateIds, estimate.id))} />
                                <span>{estimate.estimateNumber} · {estimate.clientName}</span>
                            </label>
                        ))}
                        {!matches.length && <p className="py-3 text-gray-600">{search.trim() ? 'No matching estimates.' : 'No available estimates.'}</p>}
                    </div>
                </>}
                {options && step === 1 && <>
                    <p className="text-gray-600">Who's working and where?</p>
                    <fieldset className="space-y-2">
                        <legend className="font-semibold">Workers (optional)</legend>
                        {options.workers.map(worker => (
                            <label key={worker.id} className="flex items-center gap-3 py-1">
                                <input type="checkbox" checked={workerIds.includes(worker.id)} onChange={() => setWorkerIds(toggle(workerIds, worker.id))} />
                                {worker.name}
                            </label>
                        ))}
                        {!options.workers.length && <p className="text-gray-600">No active workers available.</p>}
                    </fieldset>
                    <div className="space-y-1">
                        <label htmlFor="project-client" className="block">Client</label>
                        <select id="project-client" className={fieldClass} required value={clientId} disabled={!!estimateClientId} onChange={event => selectClient(event.target.value)}>
                            <option value="">Select a client</option>
                            {options.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
                        </select>
                    </div>
                    {locations.map((site, index) => (
                        <fieldset key={index} className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-2">
                            <legend className="px-1 font-semibold">{index === 0 ? 'Primary location' : `Additional location ${index}`}</legend>
                            {addressFields.map(([key, label]) => (
                                <label key={key} className="block space-y-1">{label}
                                    <input className={fieldClass} required={key !== 'address2'} value={site[key] ?? ''}
                                        onChange={event => setLocations(current => current.map((item, position) => position === index ? { ...item, [key]: event.target.value } : item))} />
                                </label>
                            ))}
                            {index > 0 && <button type="button" className="text-left text-red-700" onClick={() => setLocations(current => current.filter((_, position) => position !== index))}>Remove location</button>}
                        </fieldset>
                    ))}
                    <button type="button" className={secondaryClass} disabled={locations.length >= 26} onClick={() => setLocations(current => [...current, siteFrom()])}>Add another location</button>
                </>}
                {options && step === 2 && <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
                    {([
                        ['name', 'Project name', 'text'], ['startDate', 'Start date', 'date'],
                        ['estimatedEndDate', 'Estimated end date', 'date'], ['budget', 'Budget (optional)', 'number'],
                    ] as const).map(([key, label, type]) => (
                        <label key={key} className={`block space-y-1 ${key === 'name' ? 'sm:col-span-2' : ''}`}>{label}
                            <input className={fieldClass} required={key !== 'budget'} type={type} value={details[key]}
                                maxLength={key === 'name' ? 500 : undefined}
                                min={key === 'budget' ? '0' : key === 'estimatedEndDate' ? details.startDate : undefined}
                                step={key === 'budget' ? '0.01' : undefined}
                                onChange={event => setDetails({ ...details, [key]: event.target.value })} />
                        </label>
                    ))}
                    <label className="block space-y-1 sm:col-span-2">Description (optional)
                        <textarea className={fieldClass} rows={4} maxLength={10000} value={details.description} onChange={event => setDetails({ ...details, description: event.target.value })} />
                    </label>
                </fieldset>}
                <div className="flex flex-wrap gap-3 border-t border-gray-200 pt-4">
                    {step > 0 && <button type="button" className={secondaryClass} disabled={busy} onClick={() => {
                        setSaveError('');
                        setStep(step - 1);
                    }}>Back</button>}
                    {options && step === 0 && <button type="button" className={secondaryClass} onClick={() => continueFromEstimates(true)}>No existing estimates</button>}
                    {options && step === 0 && <button type="button" className={secondaryClass} onClick={() => setAttempt(value => value + 1)}>Refresh estimates</button>}
                    {options && <button type="submit" disabled={busy || (step === 0 && !selected.length)} className={primaryClass}>
                        {step < 2 ? 'Continue' : busy ? 'Creating…' : 'Create project'}
                    </button>}
                </div>
            </form>
        </div>
    );
}
