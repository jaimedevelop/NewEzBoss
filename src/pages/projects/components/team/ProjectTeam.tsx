import { primaryActionClass } from '../../../../mainComponents/ui/primaryActionClass';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { estimatesApiRequest } from '../../../../services/estimates/estimatesApi';

type Workday = {
    id: string;
    localDate: string;
    timezone: string;
    clockInAt: string;
    clockOutAt: string | null;
    netWorkedMs: number;
    breakDurationMs: number;
    lunchDurationMs: number;
    location: { latitude: number; longitude: number } | null;
};
type Assignment = {
    id: string;
    workOrderId: string;
    workOrderNumber: string;
    tasks: { id: string; name: string; completed: boolean }[];
    days: Workday[];
};
type Team = {
    members: { id: string; name: string; assignments: Assignment[] }[];
    workOrdersVisible: boolean;
};

function duration(value: number) {
    const minutes = Math.floor(value / 60_000);
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export default function ProjectTeam({ projectId, canAdd, onAdded }: {
    projectId: string;
    canAdd: boolean;
    onAdded: () => void;
}) {
    const path = `/projects/${encodeURIComponent(projectId)}/team`;
    const [team, setTeam] = useState<Team>();
    const [revision, setRevision] = useState(0);
    const [showAdd, setShowAdd] = useState(false);
    const [contact, setContact] = useState('');
    const [loadingError, setLoadingError] = useState('');
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        setLoadingError('');
        void estimatesApiRequest<Team>(path, { signal: controller.signal })
            .then(value => { if (!controller.signal.aborted) setTeam(value); })
            .catch(error => { if (!controller.signal.aborted) setLoadingError(error.message); });
        return () => controller.abort();
    }, [path, revision]);

    async function addMember(event: FormEvent) {
        event.preventDefault();
        if (saving || !contact.trim()) return;
        setSaving(true);
        setSaveError('');
        try {
            await estimatesApiRequest(path, { method: 'POST', body: JSON.stringify({ contact }) });
            setRevision(value => value + 1);
            setShowAdd(false);
            setContact('');
            onAdded();
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : 'Could not add the team member.');
        } finally {
            setSaving(false);
        }
    }

    return <section className="space-y-4">
        {loadingError && <p role="alert">{loadingError} <button className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
        {!team && !loadingError && <p role="status">Loading team…</p>}
        {team && <>
            {!team.members.length && <p className="text-gray-600">This project has no team members yet.</p>}
            {canAdd && !showAdd && <button type="button" onClick={() => setShowAdd(true)}
                className={primaryActionClass}>
                {team.members.length ? 'Add team member' : 'Add members to the team!'}
            </button>}
            {canAdd && showAdd && <form onSubmit={addMember} className="space-y-3 rounded-lg border bg-white p-4">
                <label htmlFor="project-team-contact" className="block text-sm font-medium">Employee email or phone number</label>
                <input id="project-team-contact" value={contact} onChange={event => setContact(event.target.value)}
                    required maxLength={254} disabled={saving} className="w-full max-w-md rounded-lg border px-3 py-2" />
                {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
                <div className="flex gap-3">
                    <button disabled={saving || !contact.trim()} className={primaryActionClass}>
                        {saving ? 'Adding…' : 'Add member'}
                    </button>
                    <button type="button" disabled={saving} onClick={() => { setShowAdd(false); setSaveError(''); }}>Cancel</button>
                </div>
            </form>}
            {!team.workOrdersVisible && <p className="text-sm text-gray-600">Work order details require work order access.</p>}
            {team.members.map(member => <details key={member.id} className="rounded-lg border bg-white">
                <summary className="cursor-pointer p-4 font-semibold">{member.name}</summary>
                <div className="space-y-4 border-t p-4">
                    {team.workOrdersVisible && !member.assignments.length && <p className="text-sm text-gray-600">No linked work order assignments.</p>}
                    {member.assignments.map(assignment => <section key={assignment.id} className="space-y-2">
                        <Link className="font-medium text-orange-700 underline" to={`/work-orders/${encodeURIComponent(assignment.workOrderId)}`}>
                            Work order {assignment.workOrderNumber}
                        </Link>
                        <h3 className="text-sm font-semibold">Assigned tasks</h3>
                        {assignment.tasks.length ? <ul className="list-disc pl-5 text-sm">
                            {assignment.tasks.map(task => <li key={task.id}>{task.name}{task.completed && ' (completed)'}</li>)}
                        </ul> : <p className="text-sm text-gray-600">No tasks assigned.</p>}
                        <h3 className="text-sm font-semibold">Recent workdays</h3>
                        {!assignment.days.length && <p className="text-sm text-gray-600">No workdays recorded.</p>}
                        <ul className="space-y-2">
                            {assignment.days.map(day => {
                                const time = (value: string) => new Date(value).toLocaleTimeString([], { timeZone: day.timezone, hour: 'numeric', minute: '2-digit' });
                                return <li key={day.id} className="rounded-md bg-gray-50 p-3 text-sm">
                                    <p className="font-medium">{day.localDate}</p>
                                    <p>{time(day.clockInAt)} to {day.clockOutAt ? time(day.clockOutAt) : 'in progress'} · Worked {duration(day.netWorkedMs)}</p>
                                    <p>Break {duration(day.breakDurationMs)} · Lunch {duration(day.lunchDurationMs)}</p>
                                    <p>Clock-in GPS {day.location ? `${day.location.latitude.toFixed(5)}, ${day.location.longitude.toFixed(5)}` : 'unavailable'}</p>
                                </li>;
                            })}
                        </ul>
                    </section>)}
                </div>
            </details>)}
        </>}
    </section>;
}
