import { useCallback, useEffect, useState } from 'react';
import { useAuthContext } from '../../contexts/AuthContext';
import { clockInLocation } from '../../services/employee/employeeApi';
import { estimatesApiRequest as request } from '../../services/estimates/estimatesApi';

type Target = { kind: 'project' | 'work-order' | 'pos'; id: string; label: string; address?: string };
type Day = { id: string; kind: Target['kind']; label: string; localDate: string; employeeId?: number; timezone: string; clockInAt: string; clockOutAt?: string; breakStartedAt?: string; breakEndedAt?: string; lunchStartedAt?: string; lunchEndedAt?: string; netWorkedMs: number; gpsNeedsReview: boolean };
type Location = { id?: string; name: string; address: string; employeeIds: number[] };
type Staff = { id: number; name: string; isActive: boolean };
const kinds = { project: 'Project', 'work-order': 'Work Order', pos: 'POS' };
const blankLocation: Location = { name: '', address: '', employeeIds: [] };
const time = (value: string, timeZone: string) => new Date(value).toLocaleString(undefined, { timeZone, dateStyle: 'short', timeStyle: 'short' });
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Attendance could not be loaded.';

function History({ days, employees }: { days: Day[]; employees?: Staff[] }) {
  return <section className="card space-y-3">
    <h2 className="text-lg font-semibold">{employees ? 'Company timesheet' : 'My timesheet'}</h2>
    {!days.length && <p>No shifts recorded.</p>}
    {days.map(day => <article key={day.id} className="border-t py-3 text-sm">
      {employees && <p className="font-medium">{employees.find(employee => employee.id === day.employeeId)?.name ?? 'Work Order invitee'}</p>}
      <p>{kinds[day.kind]} · {day.label}</p>
      <p>{time(day.clockInAt, day.timezone)} → {day.clockOutAt ? time(day.clockOutAt, day.timezone) : 'Active shift'}</p>
      <p>{Math.floor(day.netWorkedMs / 60000)} min worked{day.gpsNeedsReview && <span className="ml-2 font-medium text-amber-800">GPS needs review</span>}</p>
    </article>)}
  </section>;
}

function EmployeeTimeclock() {
  const [data, setData] = useState<{ targets: Target[]; workdays: Day[]; closedToday: boolean }>();
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setData(await request('/employee/timeclock'));
  }, []);
  useEffect(() => {
    const reload = () => { void refresh().catch(error => setError(errorText(error))); };
    reload();
    window.addEventListener('focus', reload);
    const interval = window.setInterval(reload, 15000);
    return () => { window.removeEventListener('focus', reload); window.clearInterval(interval); };
  }, [refresh]);
  const active = data?.workdays.find(day => !day.clockOutAt);
  const closedToday = data?.closedToday;
  const target = data?.targets.find(item => `${item.kind}/${item.id}` === selected);
  async function punch(action: string) {
    setBusy(true);
    setError('');
    try {
      const location = await clockInLocation(action);
      await request(`/employee/timeclock/${action}`, { method: 'POST', body: JSON.stringify({
        kind: target?.kind, targetId: target?.id, shiftId: active?.id, location,
      }) });
    } catch (error) {
      setError(errorText(error));
    } finally {
      await refresh().catch(error => setError(errorText(error)));
      setBusy(false);
    }
  }
  const button = (label: string, action: string) => <button className="secondary" disabled={busy} onClick={() => void punch(action)}>{label}</button>;
  return <>
    {error && <p role="alert" className="card text-red-700">{error}</p>}
    <section className="card space-y-3">
      {!data ? <p role="status">Loading attendance…</p> : active ? <>
        <h2 className="text-lg font-semibold">{kinds[active.kind]} · {active.label}</h2>
        <p>Clocked in at {time(active.clockInAt, active.timezone)}</p>
        {active.gpsNeedsReview && <p>Clock-in saved. GPS needs review.</p>}
        <div className="flex flex-wrap gap-2">
          {!active.breakStartedAt && button('Start break', 'start-break')}
          {active.breakStartedAt && !active.breakEndedAt && button('End break', 'end-break')}
          {active.breakEndedAt && !active.lunchStartedAt && button('Start lunch', 'start-lunch')}
          {active.lunchStartedAt && !active.lunchEndedAt && button('End lunch', 'end-lunch')}
          {button('Clock out', 'clock-out')}
        </div>
      </> : closedToday ? <p>Your shift is complete for today.</p> : <>
        <label className="block">Assigned work location
          <select className="mt-2 block w-full rounded border p-2" value={selected} disabled={busy} onChange={event => setSelected(event.target.value)}>
            <option value="">Choose a location</option>
            {data.targets.map(item => <option key={`${item.kind}/${item.id}`} value={`${item.kind}/${item.id}`}>{kinds[item.kind]} · {item.label}{item.address ? ` · ${item.address}` : ''}</option>)}
          </select>
        </label>
        {data.targets.length ? <button className="primary" disabled={!target || busy} onClick={() => void punch('clock-in')}>{busy ? 'Recording…' : 'Clock in'}</button> : <p>No work locations have been assigned.</p>}
      </>}
    </section>
    {data && <History days={data.workdays} />}
  </>;
}

function OfficeTimesheet() {
  const { canPerform } = useAuthContext();
  const [data, setData] = useState<{ workdays: Day[]; locations: Location[]; employees: Staff[] }>();
  const [draft, setDraft] = useState<Location>(blankLocation);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gpsOnly, setGpsOnly] = useState(false);
  const refresh = useCallback(async () => { setData(await request('/attendance')); }, []);
  useEffect(() => { void refresh().catch(error => setError(errorText(error))); }, [refresh]);
  async function save() {
    setBusy(true);
    setError('');
    try {
      await request('/attendance/pos-locations', { method: 'POST', body: JSON.stringify({
        id: draft.id, name: draft.name, address: draft.address, employeeIds: draft.employeeIds,
      }) });
      await refresh();
      setDraft(blankLocation);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return <>
    {error && <p role="alert" className="card text-red-700">{error}</p>}
    {data && <>
      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">POS locations and assignments</h2>
        {data.locations.map(site => <div key={site.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <p>{site.name} · {site.address} · {site.employeeIds.length} assigned</p>
          {canPerform('write:employees') && <button className="secondary" disabled={busy} onClick={() => setDraft({ ...site, employeeIds: site.employeeIds.filter(id => data.employees.some(employee => employee.id === id && employee.isActive)) })}>Edit</button>}
        </div>)}
        {canPerform('write:employees') && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
          <h3 className="font-semibold">{draft.id ? 'Edit location' : 'Add a location'}</h3>
          <label className="block">Location name<input className="block w-full rounded border p-2" required maxLength={150} disabled={busy} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          <label className="block">Address<input className="block w-full rounded border p-2" required maxLength={500} disabled={busy} value={draft.address} onChange={event => setDraft({ ...draft, address: event.target.value })} /></label>
          <fieldset disabled={busy} className="space-y-1"><legend className="font-medium">Assign employees</legend>
            {data.employees.filter(employee => employee.isActive).map(employee => <label key={employee.id} className="flex items-center gap-2">
              <input type="checkbox" checked={draft.employeeIds.includes(employee.id)} onChange={event => setDraft({ ...draft, employeeIds: event.target.checked ? [...draft.employeeIds, employee.id] : draft.employeeIds.filter(id => id !== employee.id) })} />{employee.name}
            </label>)}
          </fieldset>
          <div className="flex gap-2"><button className="primary" disabled={busy}>Save location</button>
            {draft.id && <button type="button" className="secondary" disabled={busy} onClick={() => setDraft(blankLocation)}>Cancel</button>}</div>
        </form>}
      </section>
      <label className="flex items-center gap-2"><input type="checkbox" checked={gpsOnly} onChange={event => setGpsOnly(event.target.checked)} />GPS needs review only</label>
      <History days={data.workdays.filter(day => !gpsOnly || day.gpsNeedsReview)} employees={data.employees} />
    </>}
  </>;
}

export default function Attendance() {
  const { membershipId, accountKind, canPerform } = useAuthContext();
  return <main key={membershipId} className="mx-auto w-full max-w-3xl space-y-4 p-3 sm:p-6">
    <h1 className="text-2xl font-bold">Attendance</h1>
    {accountKind === 'employee' && canPerform('own:attendance') && <EmployeeTimeclock />}
    {canPerform('read:employees') && <OfficeTimesheet />}
    {!(accountKind === 'employee' && canPerform('own:attendance')) && !canPerform('read:employees') && <p>Attendance access is unavailable for this membership.</p>}
  </main>;
}
