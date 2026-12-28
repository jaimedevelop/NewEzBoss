import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download } from 'lucide-react';
import type { ClientViewSettings, EstimateWithId } from '../../../services/estimates/estimates.types';
import { getDocumentIdentity, getDocumentPdfVersion } from '../../../services/estimates/documentIdentity';
import { ClientViewDocPreview } from '../../estimates/components/estimateDashboard/clientViewTab/components/ClientViewDocPreview';
import { PictureUploadGrid } from '../../../components/common/PictureUploadGrid';

const defaults: ClientViewSettings = {
  displayMode: 'list', showItemPrices: true, showGroupPrices: true, showSubtotal: true,
  showTax: true, showTotal: true, hiddenLineItems: [],
};

function DocumentPage({ value, exporting = false }: { value: EstimateWithId; exporting?: boolean }) {
  const settings = value.clientViewSettings ?? defaults;
  return <ClientViewDocPreview estimate={value} customerView groups={value.groups ?? []}
    settings={exporting ? settings : { ...settings, addImagesToEstimate: false }} deferPictures={exporting} />;
}

interface Props {
  estimate: EstimateWithId;
  reload: () => Promise<EstimateWithId | null>;
  onRefresh: (value: EstimateWithId) => void;
}

export default function CustomerDocument({ estimate, reload, onRefresh }: Props) {
  const [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState<EstimateWithId | null>(null);
  const page = useRef<HTMLDivElement>(null);
  if (estimate.clientViewSettings?.showEstimateTab === false) return null;

  async function download() {
    setBusy(true);
    try {
      const current = await reload();
      if (!current || current.id !== estimate.id) throw new Error('This document is no longer available.');
      if (current.clientViewSettings?.showEstimateTab === false || current.currentRevision !== estimate.currentRevision) {
        onRefresh(current);
        throw new Error('The document changed. Review the latest version before downloading.');
      }
      const { downloadElementAsPdf } = await import('../../../utils/pdfExport');
      // Render the freshly authorized document at paper width, independent of the phone viewport.
      flushSync(() => setCopy(current));
      if (!page.current) return;
      await downloadElementAsPdf(page.current, getDocumentIdentity(current).exportFilename,
        getDocumentPdfVersion(current, window.location.href), current.pictures);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to download the PDF. Please retry.');
    } finally {
      setCopy(null);
      setBusy(false);
    }
  }

  return <div className="space-y-4">
    <div className="flex justify-end">
      <button type="button" disabled={busy} onClick={download}
        className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-700 disabled:opacity-50">
        <Download className="h-4 w-4" />{busy ? 'Preparing…' : 'Download PDF'}
      </button>
    </div>
    <DocumentPage value={estimate} />
    {estimate.clientViewSettings?.addImagesToEstimate && !!estimate.pictures?.length && (
      <PictureUploadGrid pictures={estimate.pictures.map(p => ({ id: p.id, url: p.url, file: null, description: p.description || '' }))}
        isEditing={false} showTitle showAddButton={false} onAdd={() => {}} onRemove={() => {}} onUpdateDescription={() => {}} />
    )}
    {copy && <div aria-hidden="true" style={{ position: 'fixed', left: -10000, top: 0, width: 800 }} ref={page}>
      <DocumentPage value={copy} exporting />
    </div>}
  </div>;
}
