import { describe, expect, it } from 'vitest';
import type { Product, Requirement, ShopId } from '../types';
import { buildCompanyOrderDraft, combineCompanyQuantities, companyOrderFilename, finalizeCompanyOrder } from './companyOrderExport';
import { companyOrderSheetData } from './companyOrderSheet';

const products = new Map([
  ['p1', { id: 'p1', companyId: 'c1', name: 'Product One', packaging: '10x10' } as Product],
  ['p2', { id: 'p2', companyId: 'c1', name: 'Product Two', packaging: '100 ml' } as Product],
  ['p3', { id: 'p3', companyId: 'c2', name: 'Other Company Product', packaging: '10x5' } as Product]
]);
const requirement = (id: string, productId: string, quantityReference: string, shop: ShopId = 'SHOP_A'): Requirement => ({
  id, productId, quantityReference, requestingShopId: shop, status: 'required', sourceShopId: null,
  destinationShopId: null, createdBy: 'test-staff', createdAt: null!, updatedAt: null!
});
const requirements = [requirement('a1', 'p1', '20 pcs'), requirement('b1', 'p1', '10 pieces', 'SHOP_B'),
  requirement('a2', 'p2', '2 bottle'), requirement('a3', 'p3', '99 box')];

describe('company export quantities', () => {
  it.each([
    [['20 pcs', '10 pieces'], '30 pcs'], [['0.1 box', '0.2 boxes'], '0.3 box'],
    [['1.50 box', '2.50 box'], '4 box'], [['20', '10'], '30'], [['10 PCS', '20 pc.'], '30 pcs'],
    [['9007199254740993 pcs', '1 pcs'], '9007199254740994 pcs']
  ])('combines compatible references %j precisely', (references, result) => expect(combineCompanyQuantities(references as string[])).toBe(result));
  it.each([['1 box', '10 pcs'], ['20', '10 pcs'], ['one box', '2 box']])('requires review for incompatible references %j', (...references) => {
    expect(combineCompanyQuantities(references)).toBeNull();
  });
  it('includes both shops once per product and excludes other companies and fulfilled records', () => {
    const draft = buildCompanyOrderDraft('c1', 'Company One', [...requirements, { ...requirement('old', 'p2', '999 bottle'), status: 'to_send' }], products);
    expect(draft.lines.map((line) => [line.productId, line.quantity])).toEqual([['p1', '30 pcs'], ['p2', '2 bottle']]);
    expect(draft.ready).toBe(true);
  });
  it('uses edited company quantities before combining the final list', () => {
    const draft = buildCompanyOrderDraft('c1', 'Company One', requirements, products, { a1: '5 pcs' });
    expect(draft.lines[0].quantity).toBe('15 pcs');
  });
  it('requires final quantities, permits exclusions, and freezes a separate approved list', () => {
    const draft = buildCompanyOrderDraft('c1', 'Company One', requirements, products);
    expect(() => finalizeCompanyOrder(draft, { p1: { included: true, quantity: '' } })).toThrow('quantity');
    expect(() => finalizeCompanyOrder(draft, {})).toThrow('Select');
    const order = finalizeCompanyOrder(draft, { p1: { included: true, quantity: '  25   pcs ' }, p2: { included: false, quantity: '' } });
    expect(order.lines).toEqual([{ productId: 'p1', productName: 'Product One', packaging: '10x10', quantity: '25 pcs' }]);
    draft.lines[0].quantity = '999 pcs';
    expect(order.lines[0].quantity).toBe('25 pcs');
    expect(JSON.stringify(order)).not.toContain('SHOP_');
  });
  it('invalidates the source fingerprint when a new product is still being loaded', () => {
    const before = buildCompanyOrderDraft('c1', 'Company One', requirements, products);
    const after = buildCompanyOrderDraft('c1', 'Company One', [...requirements, requirement('new', 'not-loaded', '2 pcs')], products);
    expect(after.sourceKey).not.toBe(before.sourceKey);
    expect(after.ready).toBe(false);
    expect(() => finalizeCompanyOrder(after, { p1: { included: true, quantity: '30 pcs' } })).toThrow('loading');
  });
  it('writes literal strings to Excel, including values that resemble formulas', () => {
    const draft = buildCompanyOrderDraft('c1', 'Company One', requirements, products);
    const order = finalizeCompanyOrder(draft, { p1: { included: true, quantity: '=1+1' } });
    const sheet = companyOrderSheetData(order);
    expect(sheet[5][3]).toMatchObject({ type: String, value: '=1+1' });
    expect(JSON.stringify(sheet)).not.toContain('SHOP_');
  });
  it('creates a safe filename with the company heading and Indian date', () => {
    const draft = buildCompanyOrderDraft('c1', 'Company: One / Ltd', requirements, products);
    const order = finalizeCompanyOrder(draft, { p1: { included: true, quantity: '30 pcs' } }, new Date('2026-11-30T20:00:00Z'));
    expect(companyOrderFilename(order, 'xlsx')).toBe('Company_One_Ltd_Requirements_2026-12-01.xlsx');
  });
});
