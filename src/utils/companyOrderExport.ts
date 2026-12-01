import type { Product, Requirement } from '../types';
import { normalizeQuantityReference, validateQuantityReference } from './workflow';

export interface CompanyOrderLine {
  productId: string;
  productName: string;
  packaging: string;
  quantity: string;
}
export interface CompanyOrderDraft {
  companyId: string;
  companyName: string;
  sourceKey: string;
  ready: boolean;
  lines: Array<CompanyOrderLine & { requestedQuantities: string[] }>;
}
export interface FinalizedCompanyOrder {
  companyId: string;
  companyName: string;
  sourceKey: string;
  finalizedAt: string;
  lines: CompanyOrderLine[];
}
export type CompanyOrderSelections = Record<string, { included: boolean; quantity: string }>;
const unitAliases: Record<string, string> = {
  pc: 'pcs', pcs: 'pcs', piece: 'pcs', pieces: 'pcs', box: 'box', boxes: 'box',
  strip: 'strip', strips: 'strip', bottle: 'bottle', bottles: 'bottle', pack: 'pack', packs: 'pack',
  tablet: 'tablet', tablets: 'tablet', tab: 'tablet', tabs: 'tablet',
  capsule: 'capsule', capsules: 'capsule', cap: 'capsule', caps: 'capsule', carton: 'carton', cartons: 'carton'
};

// Different units need an explicit Admin quantity; packaging is not a reliable
// conversion factor between boxes and pieces.
export const combineCompanyQuantities = (references: string[]): string | null => {
  if (!references.length) return null;
  if (references.length === 1) return normalizeQuantityReference(references[0]);
  const parts = references.map((reference) => {
    const match = normalizeQuantityReference(reference).match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
    if (!match) return null;
    const unit = match[2].toLowerCase().replace(/\.$/, '');
    return { number: match[1], unit: unitAliases[unit] ?? unit };
  });
  if (parts.some((part) => !part)) return null;
  const parsed = parts as Array<{ number: string; unit: string }>;
  if (!parsed.every((part) => part.unit === parsed[0].unit)) return null;
  const scale = Math.max(...parsed.map((part) => part.number.split('.')[1]?.length ?? 0));
  const total = parsed.reduce((sum, part) => {
    const [whole, fraction = ''] = part.number.split('.');
    return sum + BigInt(whole + fraction.padEnd(scale, '0'));
  }, 0n).toString().padStart(scale + 1, '0');
  const number = scale ? `${total.slice(0, -scale)}.${total.slice(-scale)}`.replace(/\.?0+$/, '') : total;
  const combined = `${number}${parsed[0].unit ? ` ${parsed[0].unit}` : ''}`;
  return validateQuantityReference(combined) ? null : combined;
};

export const buildCompanyOrderDraft = (
  companyId: string, companyName: string, requirements: Requirement[],
  products: Map<string, Product>, quantities: Record<string, string> = {}
): CompanyOrderDraft => {
  const rows = requirements.filter((row) => row.status === 'required' && products.get(row.productId)?.companyId === companyId)
    .sort((left, right) => left.id.localeCompare(right.id));
  const grouped = new Map<string, Requirement[]>();
  for (const row of rows) grouped.set(row.productId, [...(grouped.get(row.productId) ?? []), row]);
  const lines = Array.from(grouped, ([productId, productRows]) => {
    const product = products.get(productId)!;
    const requestedQuantities = productRows.map((row) => quantities[row.id] ?? row.quantityReference);
    return { productId, productName: product.name, packaging: product.packaging,
      quantity: combineCompanyQuantities(requestedQuantities) ?? '', requestedQuantities };
  }).sort((left, right) => left.productName.localeCompare(right.productName));
  const unresolved = requirements.filter((row) => row.status === 'required' && !products.has(row.productId));
  return { companyId, companyName, lines, ready: unresolved.length === 0, sourceKey: JSON.stringify([companyId, companyName, unresolved.map((row) => row.id), rows.map((row) => [
    row.id, row.createdAt?.seconds, row.createdAt?.nanoseconds, row.updatedAt?.seconds, row.updatedAt?.nanoseconds,
    row.quantityReference, quantities[row.id], products.get(row.productId)?.name, products.get(row.productId)?.packaging
  ])]) };
};

export const finalizeCompanyOrder = (
  draft: CompanyOrderDraft, selections: CompanyOrderSelections, finalizedAt = new Date()
): FinalizedCompanyOrder => {
  if (!draft.ready) throw new Error('Wait for product details to finish loading.');
  const lines = draft.lines.filter((line) => selections[line.productId]?.included).map((line) => {
    const quantity = normalizeQuantityReference(selections[line.productId].quantity);
    const error = validateQuantityReference(quantity);
    if (error) throw new Error(`${line.productName}: ${error}`);
    return { productId: line.productId, productName: line.productName, packaging: line.packaging, quantity };
  });
  if (!lines.length) throw new Error('Select at least one product for the final list.');
  return { companyId: draft.companyId, companyName: draft.companyName, sourceKey: draft.sourceKey,
    finalizedAt: finalizedAt.toISOString(), lines };
};
export const companyOrderDate = (order: FinalizedCompanyOrder) => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeZone: 'Asia/Kolkata'
}).format(new Date(order.finalizedAt));
export const companyOrderFilename = (order: FinalizedCompanyOrder, extension: 'pdf' | 'xlsx') => {
  const company = Array.from(order.companyName).filter((character) => character.charCodeAt(0) >= 32)
    .join('').replace(/[<>:"/\\|?*]/g, '').trim().replace(/\s+/g, '_').slice(0, 90) || 'Company';
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(order.finalizedAt));
  return `${company}_Requirements_${date}.${extension}`;
};
