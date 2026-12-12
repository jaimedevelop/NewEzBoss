import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Wrench } from 'lucide-react';
import { useAuthContext } from '../../contexts/AuthContext';
import VariableHeader from '../../mainComponents/ui/VariableHeader';
import { errorMessage } from '../../services/estimates/estimatesApi';
import ClaimsTab from '../estimates/components/estimateDashboard/claimsTab/ClaimsTab';
import { claimJobDetails, claimJobTitle, listClaimJobs, type ClaimJobListRow } from '../estimates/components/estimateDashboard/claimsTab/claimsApi';

export default function Claims() {
  const { canPerform, membershipId } = useAuthContext();
  const [params, setParams] = useSearchParams();
  return <ClaimsWorkspace key={membershipId} jobId={params.get('job')} canCreate={canPerform('write:estimates')}
    openJob={id => setParams(id ? { job: String(id) } : {})} />;
}

function ClaimsWorkspace({ jobId, canCreate, openJob }: {
  jobId: string | null; canCreate: boolean; openJob: (jobId: number | null) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [estimate, setEstimate] = useState<ClaimJobListRow | null>(null);
  const [search, setSearch] = useState('');
  const [pickerSearch, setPickerSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<ClaimJobListRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const query = picking ? pickerSearch : search;

  useEffect(() => {
    if (jobId || estimate) return;
    const controller = new AbortController();
    setError('');
    setLoading(true);
    const timer = window.setTimeout(() => {
      void listClaimJobs(picking, query, offset, controller.signal).then(page => {
        if (controller.signal.aborted) return;
        setRows(page.jobs);
        setHasMore(page.hasMore);
      }).catch(error => {
        if (!controller.signal.aborted) setError(errorMessage(error, 'Could not load jobs.'));
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, query ? 250 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [picking, query, offset, jobId, estimate, retry]);

  function showPicker(next: boolean) {
    setPicking(next);
    setOffset(0);
    setPickerSearch('');
    setLoading(true);
  }

  return (
    <div className="space-y-8">
      <VariableHeader
        title="Claims"
        subtitle="Find a job’s callback and repair history."
        Icon={Wrench}
        className="max-lg:pt-16 sm:max-lg:-mt-6"
        rightAction={canCreate && !picking && !jobId ? {
          label: 'New Claim',
          onClick: () => showPicker(true),
          Icon: Plus,
        } : undefined}
      />
      <div className="space-y-4 sm:space-y-6">
        {jobId ? <>
          <button className="text-sm font-medium text-orange-700" onClick={() => openJob(null)}>Back to claims</button>
          <ClaimsTab key={jobId} path={`/claims/jobs/${encodeURIComponent(jobId)}`} canCreate={canCreate} workspace />
        </> : estimate && canCreate ? <>
          <button className="text-sm font-medium text-orange-700" onClick={() => setEstimate(null)}>Choose a different job</button>
          <p className="break-words font-semibold">{claimJobTitle(estimate)} <span className="font-normal text-gray-600">{claimJobDetails(estimate)}</span></p>
          <ClaimsTab key={estimate.documentId} path={`/estimates/${estimate.documentId}/claims`} canCreate={canCreate} startAdding
            onSaved={id => { setEstimate(null); showPicker(false); openJob(id); }} />
        </> : <>
          {picking && <button className="text-sm font-medium text-orange-700" onClick={() => showPicker(false)}>Back to claims</button>}
          <label className="block text-sm font-semibold text-gray-900">
            {picking ? 'Find an estimate for this job' : 'Search claims'}
            <input type="search" value={query} placeholder="Client, address, project, or document number"
              onChange={event => {
                if (picking) setPickerSearch(event.target.value); else setSearch(event.target.value);
                setOffset(0);
                setLoading(true);
              }}
              className="mt-1 block w-full rounded-lg border border-gray-300 p-3 text-base font-normal" />
          </label>
          {error ? <div role="alert" className="text-sm text-red-700">{error} <button onClick={() => setRetry(value => value + 1)} className="underline">Retry</button></div>
            : loading ? <p role="status" className="text-sm text-gray-600">Loading jobs…</p>
              : rows.length === 0 ? <p className="text-sm text-gray-600">{picking ? 'No active estimates match.' : query ? 'No matching claim histories.' : 'No claims yet.'}</p>
                : <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                  <table aria-label={picking ? 'Estimates for a new claim' : 'Claim histories'}
                    className={`w-full table-fixed border-collapse text-left text-sm ${picking ? 'min-w-[20rem]' : 'min-w-[32rem]'}`}>
                    <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                      <tr>
                        {(picking ? ['Job', 'Details'] : ['Job', 'Details', 'Callbacks', 'Last logged']).map(label =>
                          <th key={label} scope="col" style={{ width: label === 'Last logged' ? 112 : label === 'Callbacks' ? 90 : label === 'Job' ? '32%' : undefined }}
                            className="border-b border-r border-gray-200 px-3 py-2 last:border-r-0">{label}</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(row => <tr key={row.jobId} className="border-b border-gray-100 align-top last:border-b-0 hover:bg-gray-50">
                        <th scope="row" className="border-r border-gray-100 px-3 py-2 font-semibold">
                          <button className="break-words text-left text-orange-800 hover:underline"
                            onClick={() => picking ? setEstimate(row) : openJob(row.jobId)}>{claimJobTitle(row)}</button>
                        </th>
                        <td className="break-words px-3 py-2 text-gray-700">{claimJobDetails(row) || '—'}</td>
                        {!picking && <>
                          <td className="border-l border-gray-100 px-3 py-2 text-right tabular-nums">{row.claimCount ?? '—'}</td>
                          <td className="whitespace-nowrap border-l border-gray-100 px-3 py-2">
                            {row.lastClaimAt ? <time dateTime={row.lastClaimAt}>{new Date(row.lastClaimAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time> : '—'}
                          </td>
                        </>}
                      </tr>)}
                    </tbody>
                  </table>
                </div>}
          {!loading && !error && (offset > 0 || hasMore) && <div className="flex gap-4 text-sm font-medium text-orange-700">
            {offset > 0 && <button onClick={() => { setLoading(true); setOffset(offset - 25); }}>Previous jobs</button>}
            {hasMore && <button onClick={() => { setLoading(true); setOffset(offset + 25); }}>Next jobs</button>}
          </div>}
        </>}
      </div>
    </div>
  );
}
