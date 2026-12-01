import { Download, FileSpreadsheet, FileText, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Modal, useToast } from './ui';
import { downloadCompanyOrder } from '../services/companyOrderDownloads';
import { finalizeCompanyOrder, type CompanyOrderDraft, type CompanyOrderSelections, type FinalizedCompanyOrder } from '../utils/companyOrderExport';

const selectLines = (draft: CompanyOrderDraft): CompanyOrderSelections => Object.fromEntries(draft.lines.map((line) => [line.productId, { included: true, quantity: line.quantity }]));
export const CompanyOrderDownloadDialog = ({ draft, onClose }: { draft: CompanyOrderDraft; onClose: () => void }) => {
  const [sourceKey, setSourceKey] = useState(draft.sourceKey);
  const [selections, setSelections] = useState<CompanyOrderSelections>(() => selectLines(draft));
  const [finalized, setFinalized] = useState<FinalizedCompanyOrder | null>(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState<'pdf' | 'xlsx' | null>(null);
  const toast = useToast();
  // Invalidate approval if a Staff/Admin changes the live source during review.
  if (sourceKey !== draft.sourceKey) {
    setSourceKey(draft.sourceKey); setSelections(selectLines(draft));
    setFinalized(null); setError('Requirements changed. Review and finalize the updated list.');
  }
  const finalize = () => {
    try { setFinalized(finalizeCompanyOrder(draft, selections)); setError(''); }
    catch (actionError) { setError(actionError instanceof Error ? actionError.message : 'Check the final quantities.'); }
  };
  const download = async (format: 'pdf' | 'xlsx') => {
    if (!finalized || finalized.sourceKey !== draft.sourceKey || downloading) return;
    setDownloading(format);
    try { await downloadCompanyOrder(finalized, format); }
    catch { toast('The file could not be downloaded. Please try again.', 'error'); }
    finally { setDownloading(null); }
  };
  return <Modal title={draft.companyName} onClose={downloading ? () => undefined : onClose} wide>
    <div className="company-download-dialog">
      <p className="company-download-status">{!draft.ready ? 'Loading product details...' : finalized ? 'Finalized company list' : 'Review combined quantities'}</p>
      {error ? <p className="inline-alert" role="alert">{error}</p> : null}
      {!draft.lines.length ? <p>No pending requirements for this company.</p> : <div className="company-download-lines">
        {draft.lines.map((line) => {
          const selection = selections[line.productId] ?? { included: true, quantity: line.quantity };
          if (finalized && !selection.included) return null;
          return <div className={`company-download-line${selection.included ? '' : ' is-excluded'}`} key={line.productId}>
            <div className="company-download-line__identity">
              {!finalized ? <input type="checkbox" aria-label={`Include ${line.productName}`} checked={selection.included}
                onChange={(event) => setSelections((current) => ({ ...current, [line.productId]: { ...selection, included: event.target.checked } }))} /> : null}
              <div><strong>{line.productName}</strong><span>{line.packaging}</span></div>
            </div>
            {finalized ? <strong className="company-download-final-quantity">{finalized.lines.find((finalLine) => finalLine.productId === line.productId)?.quantity}</strong> : <label>
              <span>Final quantity</span>
              <input type="text" value={selection.quantity} maxLength={40} disabled={!selection.included}
                aria-label={`Final quantity for ${line.productName}`}
                placeholder={line.quantity ? 'Final quantity' : 'Enter combined quantity'}
                onChange={(event) => setSelections((current) => ({ ...current, [line.productId]: { ...selection, quantity: event.target.value } }))} />
              {!line.quantity ? <small>Requested: {line.requestedQuantities.join(' + ')}</small> : null}
            </label>}
          </div>;
        })}
      </div>}
      <div className="company-download-actions">
        {finalized ? <>
          <button type="button" className="button button--secondary" disabled={Boolean(downloading)} onClick={() => setFinalized(null)}><Pencil size={17} />Edit list</button>
          <button type="button" className="button button--primary" disabled={Boolean(downloading)} onClick={() => void download('pdf')}><FileText size={17} />{downloading === 'pdf' ? 'Downloading...' : 'Download PDF'}</button>
          <button type="button" className="button button--success" disabled={Boolean(downloading)} onClick={() => void download('xlsx')}><FileSpreadsheet size={17} />{downloading === 'xlsx' ? 'Downloading...' : 'Download Excel'}</button>
        </> : <button type="button" className="button button--primary" disabled={!draft.lines.length || !draft.ready} onClick={finalize}><Download size={17} />Finalize list</button>}
      </div>
    </div>
  </Modal>;
};
