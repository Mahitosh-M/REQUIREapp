import { useState, type FormEvent } from 'react';
import type { Requirement } from '../types';
import { getFriendlyDataError, updateRequirementSendQuantity } from '../services/dataService';
import { splitSendQuantity, type SendQuantityPart } from '../utils/sendQuantity';
import { useToast } from './ui';

export const EditableSendQuantity = ({ requirement, onEditingChange }: {
  requirement: Requirement;
  onEditingChange: (editing: boolean) => void;
}) => {
  const parts = splitSendQuantity(requirement.sendQuantityReference ?? requirement.quantityReference);
  const [editing, setEditing] = useState<SendQuantityPart | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const close = () => { setEditing(null); onEditingChange(false); };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    try {
      await updateRequirementSendQuantity(requirement.id, editing, draft, requirement.createdAt);
      close();
    } catch (error) {
      toast(getFriendlyDataError(error), 'error');
    } finally { setSaving(false); }
  };
  return <div className="send-quantity-editor">
    <span>Sending</span>
    {editing ? <form onSubmit={(event) => void save(event)}>
      <input autoFocus type="text" inputMode={editing === 'quantity' ? 'decimal' : 'text'}
        aria-label={editing === 'quantity' ? 'Sending quantity' : 'Sending unit'}
        value={draft} maxLength={editing === 'quantity' ? 40 : 20} disabled={saving}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Escape' && !saving) close(); }} />
      <button className="button button--success" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
      <button className="button button--ghost" type="button" disabled={saving} onClick={close}>Cancel</button>
    </form> : <div className="send-quantity-editor__parts">
      {(['quantity', 'unit'] as const).map((part) => <button type="button" key={part}
        className="send-quantity-part" aria-label={`Edit sending ${part}: ${parts[part] || 'not set'}`}
        onClick={() => { setDraft(parts[part]); setEditing(part); onEditingChange(true); }}>
        {parts[part] || 'Unit'}
      </button>)}
    </div>}
  </div>;
};
