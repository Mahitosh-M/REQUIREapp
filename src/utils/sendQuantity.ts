import { normalizeQuantityReference, validateQuantityReference } from './workflow';

export type SendQuantityPart = 'quantity' | 'unit';

export const splitSendQuantity = (reference: string) => {
  const match = reference.trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  return match ? { quantity: match[1], unit: match[2] } : { quantity: reference.trim(), unit: '' };
};

export const replaceSendQuantityPart = (reference: string, part: SendQuantityPart, value: string) => {
  const normalized = normalizeQuantityReference(value);
  if (part === 'quantity' && (!/^\d+(?:\.\d+)?$/.test(normalized) || !Number.isFinite(Number(normalized)) || Number(normalized) <= 0)) {
    throw new Error('Enter a quantity greater than zero.');
  }
  if (part === 'unit' && normalized.length > 20) throw new Error('Keep the unit within 20 characters.');
  const parts = { ...splitSendQuantity(reference), [part]: normalized };
  const next = normalizeQuantityReference(`${parts.quantity} ${parts.unit}`);
  const error = validateQuantityReference(next);
  if (error) throw new Error(error);
  return next;
};
