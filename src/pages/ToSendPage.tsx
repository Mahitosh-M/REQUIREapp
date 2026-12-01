import { PackageX, PlaneTakeoff, Send } from 'lucide-react';
import { useState } from 'react';
import { EditableSendQuantity } from '../components/EditableSendQuantity';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState, PageHeader, RequirementCard, useToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCatalogue } from '../context/CatalogueContext';
import { useRequirements } from '../hooks/useRequirements';
import { getFriendlyDataError, markRequirementNotAvailable, markRequirementSent } from '../services/dataService';
import type { Requirement } from '../types';
import { getOtherShopId, getShopName } from '../utils/shops';

export const ToSendPage = () => {
  const { actingShopId } = useAuth();
  const { companyMap } = useCatalogue();
  const { requirements, products, loading, error } = useRequirements('to_send', actingShopId);
  const [confirming, setConfirming] = useState<Requirement | null>(null);
  const [busyId, setBusyId] = useState('');
  const [editingIds, setEditingIds] = useState<Set<string>>(() => new Set());
  const toast = useToast();

  const sent = async (requirement: Requirement) => {
    setBusyId(requirement.id);
    try {
      await markRequirementSent(requirement.id);
    } catch (actionError) {
      toast(getFriendlyDataError(actionError), 'error');
    } finally {
      setBusyId('');
    }
  };

  const returnToRequired = async () => {
    if (!confirming || !actingShopId) return;
    setBusyId(confirming.id);
    try {
      await markRequirementNotAvailable(confirming.id, actingShopId, confirming.createdAt);
      toast('Returned to Required.');
      setConfirming(null);
    } catch (actionError) {
      toast(getFriendlyDataError(actionError), 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="page-stack">
      <PageHeader eyebrow={actingShopId ? `Send to ${getShopName(getOtherShopId(actingShopId))}` : undefined} title="To Send" />
      {loading ? <LoadingState label="Loading packing list" /> : error ? <ErrorState message={error} /> : !requirements.length ? (
        <EmptyState icon={<Send size={30} />} title="No items to send" />
      ) : (
        <div className="card-grid">
          {requirements.map((requirement) => {
            const product = products.get(requirement.productId);
            const quantityKey = `${requirement.id}:${requirement.createdAt?.toMillis()}`;
            return (
              <RequirementCard
                key={requirement.id}
                requirement={requirement}
                product={product}
                company={product ? companyMap.get(product.companyId) : undefined}
                quantityEditor={<EditableSendQuantity key={quantityKey} requirement={requirement}
                  onEditingChange={(editing) => setEditingIds((current) => {
                    const next = new Set(current);
                    if (editing) next.add(quantityKey); else next.delete(quantityKey);
                    return next;
                  })} />}
                actions={<>
                  <button className="button button--danger-soft" type="button" disabled={busyId === requirement.id || editingIds.has(quantityKey)} onClick={() => setConfirming(requirement)}><PackageX size={18} />Not available</button>
                  <button className="button button--success" type="button" disabled={busyId === requirement.id || editingIds.has(quantityKey)} onClick={() => void sent(requirement)}><PlaneTakeoff size={18} />{busyId === requirement.id ? 'Sending...' : 'Sent'}</button>
                </>}
              />
            );
          })}
        </div>
      )}
      {confirming ? (
        <ConfirmDialog
          title="Return to Required?"
          message="This item will leave the packing list and return to the shared Required list for company ordering."
          confirmLabel="Return to Required"
          busy={busyId === confirming.id}
          onClose={() => setConfirming(null)}
          onConfirm={() => void returnToRequired()}
        />
      ) : null}
    </div>
  );
};
