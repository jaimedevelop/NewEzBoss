import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { claimJobDetails, claimJobTitle, type ClaimJobSummary } from './claimsApi';
import { errorMessage, estimatesApiRequest } from '../../../../../services/estimates/estimatesApi';

const fields = [
  { key: 'name', label: 'Name', maxLength: 200, placeholder: 'e.g. Recurring roof leak' },
  { key: 'location', label: 'Location', maxLength: 500, placeholder: 'e.g. North wall above the kitchen window' },
  { key: 'issueDescription', label: 'Issue description', maxLength: 5000, placeholder: 'What went wrong on this visit?' },
  { key: 'notes', label: 'Notes (optional)', maxLength: 5000, placeholder: 'How did you fix it? What should you check next time?' },
] as const;
type ClaimDetails = Record<typeof fields[number]['key'], string>;
type Claim = ClaimDetails & { id: string; revision: number; photos: string[]; createdAt: string };
type ClaimsResponse = { archived: boolean; jobId: number; claims: Claim[]; job?: ClaimJobSummary & { documentId: number | null } };
const emptyDetails: ClaimDetails = { name: '', location: '', issueDescription: '', notes: '' };

async function claimPhoto(file: File) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    for (const size of [1200, 900, 640]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = canvas.toDataURL('image/jpeg', 0.73).split(',')[1];
      if (jpeg && jpeg.length <= 260000) return jpeg;
    }
    throw new Error('Photo too large');
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export default function ClaimsTab({ path, canCreate, workspace = false, startAdding = false, onSaved }: {
  path: string;
  canCreate: boolean;
  workspace?: boolean;
  startAdding?: boolean;
  onSaved?: (jobId: number) => void;
}) {
  const [data, setData] = useState<ClaimsResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [draftId, setDraftId] = useState<string | null>(() => startAdding ? crypto.randomUUID() : null);
  const [details, setDetails] = useState(emptyDetails);
  const [photos, setPhotos] = useState<string[]>([]);
  const [revision, setRevision] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const inFlight = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    estimatesApiRequest<ClaimsResponse>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(error => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error, 'Could not load claims.'));
      });
    return () => controller.abort();
  }, [path, reload]);

  function closeForm() {
    setDraftId(null);
    setPhotos([]);
    setRevision(undefined);
    setDetails(emptyDetails);
    setSaveError('');
    addButton.current?.focus();
  }

  async function saveClaim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || inFlight.current || !draftId || !canCreate || data?.archived !== false) return;
    if (![details.name, details.location, details.issueDescription].every(value => value.trim())) {
      setSaveError('Enter a name, location, and issue description.');
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setSaveError('');
    try {
      const claim = await estimatesApiRequest<Claim>(path, {
        method: 'POST', body: JSON.stringify({ ...details, id: draftId, revision, photos }),
      });
      setData(current => current && ({ ...current, claims: revision ? current.claims.map(row => row.id === claim.id ? claim : row) : [claim, ...current.claims.filter(item => item.id !== claim.id)] }));
      closeForm();
      onSaved?.(data.jobId);
    } catch (error) {
      setSaveError(errorMessage(error, 'Could not save the claim. Try again.'));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="mt-4 rounded-lg border border-gray-200 bg-white p-4 sm:p-6" aria-labelledby="claims-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="claims-heading" className="text-lg font-semibold text-gray-900">{workspace && data?.job ? claimJobTitle(data.job) : 'Claims'}</h2>
          {workspace && data?.job && <p className="mt-1 text-sm text-gray-700">{claimJobDetails(data.job)}</p>}
          <p className="text-sm text-gray-600">Keep a record of each return visit and repair at this job site.</p>
          {workspace && data?.job?.documentId && <Link className="mt-2 inline-block text-sm text-orange-700 underline" to={`/estimates/${data.job.documentId}?tab=claims`}>Open document Claims tab</Link>}
          {!workspace && !startAdding && !!data?.claims.length && <Link className="mt-2 inline-block text-sm text-orange-700 underline" to={`/claims?job=${data.jobId}`}>View all claims for this job</Link>}
        </div>
        {canCreate && data?.archived === false && (
          <button type="button" ref={addButton} aria-label="Add claim" title="Add claim" aria-expanded={Boolean(draftId)}
            disabled={Boolean(draftId)} onClick={() => { if (!draftId) setDraftId(crypto.randomUUID()); }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-orange-600 text-white hover:bg-orange-700">
            <Plus aria-hidden="true" size={22} />
          </button>
        )}
      </div>

      {draftId && canCreate && data?.archived === false && (
        <form onSubmit={saveClaim} className="mt-4 rounded-lg border border-gray-200 p-4">
          <h3 className="mb-3 font-semibold">{revision ? 'Edit claim' : 'Add claim'}</h3>
          <fieldset disabled={saving} className="min-w-0 space-y-3">
            {fields.map(({ key, label, maxLength, placeholder }) => {
              const Control = key === 'name' || key === 'location' ? 'input' : 'textarea';
              return (
                <label key={key} className="block text-sm font-medium">
                  {label}
                  <Control className="mt-1 block w-full rounded-md border border-gray-300 p-2 text-base font-normal"
                    value={details[key]} onChange={event => setDetails({ ...details, [key]: event.target.value })}
                    maxLength={maxLength} placeholder={placeholder} required={key !== 'notes'} autoFocus={key === 'name'} />
                </label>
              );
            })}
            <div className="flex flex-wrap gap-3">
              {photos.map((photo, index) => <div key={index}>
                <img className="h-24 w-24 object-contain" src={'data:image/jpeg;base64,' + photo} alt={`Photo ${index + 1}`} />
                <button type="button" className="text-red-700" onClick={() => setPhotos(photos.filter((_, i) => i !== index))}>Remove</button>
              </div>)}
            </div>
            {photos.length < 3 && <label className="block text-sm">Add photo (up to 3)
              <input className="block w-full" type="file" accept="image/*" onChange={async event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                setSaving(true);
                setSaveError('');
                try {
                  const jpeg = await claimPhoto(file);
                  setPhotos([...photos, jpeg]);
                } catch {
                  setSaveError('Could not read this photo. Try a smaller JPEG or PNG.');
                } finally {
                  setSaving(false);
                }
              }} />
            </label>}
            {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white">
                {saving ? 'Saving…' : 'Save claim'}
              </button>
              <button type="button" onClick={closeForm} className="rounded-lg px-4 py-2 text-gray-700">Cancel</button>
            </div>
          </fieldset>
        </form>
      )}

      {loadError ? (
        <div className="mt-4">
          <p role="alert" className="text-sm text-red-700">{loadError}</p>
          <button type="button" className="mt-2 text-sm font-medium text-orange-700" onClick={() => {
            setLoadError('');
            setReload(value => value + 1);
          }}>Retry</button>
        </div>
      ) : !data ? <p role="status" className="mt-4 text-sm text-gray-600">Loading claims…</p>
        : data.claims.length === 0 ? <p className="mt-4 text-sm text-gray-600">No claims yet.</p>
          : <div className="mt-4 overflow-x-auto rounded-lg border border-gray-200">
            <table aria-label="Claim visits" className="w-full min-w-[42rem] table-fixed border-collapse text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                <tr>
                  {['Name', 'Location', 'Issue description', 'Notes', 'Logged'].map(label =>
                    <th key={label} scope="col" className={`border-b border-r border-gray-200 px-3 py-2 last:border-r-0 ${label === 'Logged' ? 'w-28' : ''}`}>{label}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.claims.map(claim => (
                  <tr key={claim.id} className="break-words border-b border-gray-100 align-top last:border-b-0">
                    <th scope="row" className="border-r border-gray-100 px-3 py-2 font-semibold">{claim.name}
                      {canCreate && !data.archived && !draftId && claim.revision > 0 && <button type="button" className="block py-2 text-orange-700 underline"
                        onClick={() => {
                          setDetails({ name: claim.name, location: claim.location, issueDescription: claim.issueDescription, notes: claim.notes });
                          setPhotos(claim.photos ?? []);
                          setRevision(claim.revision);
                          setDraftId(claim.id);
                        }}>Edit claim</button>}
                      {claim.photos?.map((photo, i) => <div key={i}><button type="button" className="block py-1" onClick={event => event.currentTarget.parentElement?.querySelector('dialog')?.showModal()}>
                        <img className="max-h-24" src={'data:image/jpeg;base64,' + photo} alt={`View photo ${i + 1}`} />
                      </button>
                      <dialog className="m-auto p-3 backdrop:bg-black/60">
                        <form method="dialog"><button className="p-2">Close</button></form>
                        <img className="max-h-[75vh]" src={'data:image/jpeg;base64,' + photo} alt={claim.name} />
                      </dialog></div>)}
                    </th>
                    {fields.filter(({ key }) => key !== 'name').map(({ key }) =>
                      <td key={key} className="whitespace-pre-wrap border-r border-gray-100 px-3 py-2">{claim[key] || '—'}</td>
                    )}
                    <td className="whitespace-nowrap px-3 py-2 text-gray-600">
                      <time dateTime={claim.createdAt}>{new Date(claim.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
    </section>
  );
}
