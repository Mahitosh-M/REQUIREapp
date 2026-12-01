import { readFileSync } from 'node:fs';
import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore, type Unsubscribe } from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Requirement } from '../src/types';

const session = vi.hoisted(() => ({ db: null as unknown as Firestore, uid: '' }));
vi.mock('../src/firebase', () => ({
  get db() { return session.db; },
  auth: { get currentUser() { return session.uid ? { uid: session.uid } : null; } }
}));
import {
  createRequirement, declineOtherShopRequirement, listenAllRequirements, listenIncomingRequirements,
  listenRequiredRequirements, listenToSendRequirements, markRequirementAvailable,
  markRequirementCompanyOrdered, markRequirementNotAvailable, markRequirementSent, updateRequirementSendQuantity
} from '../src/services/dataService';
import { isOtherShopRequirementVisible } from '../src/utils/requirementVisibility';

let environment: RulesTestEnvironment;
let unsubscribes: Unsubscribe[] = [];
const staff = ['staff-a1', 'staff-a2', 'staff-a3'];
const viewers = [...staff, 'admin'];
const path = 'requirements/SHOP_B_product_test';
const contexts = new Map<string, Firestore>();
const asUser = (uid: string) => { session.uid = uid; session.db = contexts.get(uid)!; return session.db; };
const now = () => serverTimestamp();

beforeAll(async () => {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw new Error('Local Firestore emulator required');
  environment = await initializeTestEnvironment({ projectId: 'demo-requireapp-shop-sync', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  for (const uid of [...viewers, 'staff-b']) contexts.set(uid, environment.authenticatedContext(uid).firestore() as unknown as Firestore);
});
beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const base = { active: true, createdAt: Timestamp.fromMillis(1), updatedAt: Timestamp.fromMillis(1) };
    for (const uid of [...viewers, 'staff-b']) await setDoc(doc(db, 'users', uid), {
      ...base, uid, email: `${uid}@example.test`, name: uid,
      role: uid === 'admin' ? 'admin' : 'staff', shopId: uid === 'admin' ? null : uid === 'staff-b' ? 'SHOP_B' : 'SHOP_A'
    });
    await setDoc(doc(db, 'companies/company_test'), { ...base, name: 'Test', normalizedName: 'test', createdBy: 'admin' });
    await setDoc(doc(db, 'products/product_test'), {
      ...base, companyId: 'company_test', name: 'Test Product', normalizedName: 'test product', packaging: '10x10',
      normalizedPackaging: '10x10', catalogueKey: 'test product|10x10', reviewStatus: 'approved', createdBy: 'admin', createdByShopId: null
    });
  });
});
afterEach(() => { unsubscribes.forEach((unsubscribe) => unsubscribe()); unsubscribes = []; });
afterAll(async () => { await environment?.cleanup(); });

const postFromB = async () => {
  asUser('staff-b');
  await createRequirement({ productId: 'product_test', shopId: 'SHOP_B', quantityReference: '20 pcs', createdBy: 'staff-b' });
  return (await getDoc(doc(session.db, path))).data()!.createdAt as Timestamp;
};

const observe = () => {
  const state = new Map<string, { required: Requirement[]; toSend: Requirement[]; incoming: Requirement[]; all: Requirement[] }>();
  const errors: Error[] = [];
  for (const uid of viewers) {
    asUser(uid);
    const rows = { required: [] as Requirement[], toSend: [] as Requirement[], incoming: [] as Requirement[], all: [] as Requirement[] };
    state.set(uid, rows);
    unsubscribes.push(listenRequiredRequirements((data) => { rows.required = data; }, (error) => errors.push(error)));
    unsubscribes.push(listenToSendRequirements('SHOP_A', (data) => { rows.toSend = data; }, (error) => errors.push(error)));
    unsubscribes.push(listenIncomingRequirements('SHOP_B', (data) => { rows.incoming = data; }, (error) => errors.push(error)));
    if (uid === 'admin') unsubscribes.push(listenAllRequirements((data) => { rows.all = data; }, (error) => errors.push(error)));
  }
  const visible = () => viewers.map((uid) => state.get(uid)!.required.filter((row) => isOtherShopRequirementVisible(row, 'SHOP_A')).length);
  return { state, errors, visible };
};

describe('Shop B requirements shared by three Shop A Staff and Admin', () => {
  it.each(staff)('%s declining hides the record for all three Staff and Admin without deleting it', async (uid) => {
    const live = observe();
    const createdAt = await postFromB();
    await expect.poll(live.visible).toEqual([1, 1, 1, 1]);
    asUser(uid);
    await declineOtherShopRequirement('SHOP_B_product_test', 'SHOP_A', createdAt);
    await expect.poll(live.visible).toEqual([0, 0, 0, 0]);
    await expect.poll(() => live.state.get('admin')!.all[0]?.unavailableBy).toBe(uid);
    for (const viewer of viewers) expect(live.state.get(viewer)!.toSend).toHaveLength(0);
    asUser('admin');
    expect((await getDoc(doc(session.db, path))).data()).toMatchObject({ status: 'required', unavailableByShopId: 'SHOP_A', unavailableBy: uid, quantityReference: '20 pcs' });
    await markRequirementCompanyOrdered('SHOP_B_product_test', '15 pcs');
    await expect.poll(() => live.state.get('admin')!.incoming[0]?.companyOrderQuantityReference).toBe('15 pcs');
    expect(live.errors).toEqual([]);
  }, 15000);

  it.each(staff)('%s accepting moves the record to every Staff and Admin To Send list', async (uid) => {
    const live = observe();
    const createdAt = await postFromB();
    await expect.poll(live.visible).toEqual([1, 1, 1, 1]);
    asUser(uid);
    await markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    await expect.poll(live.visible).toEqual([0, 0, 0, 0]);
    await expect.poll(() => viewers.map((viewer) => live.state.get(viewer)!.toSend.length)).toEqual([1, 1, 1, 1]);
    for (const viewer of viewers) expect(live.state.get(viewer)!.toSend[0]).toMatchObject({ sourceShopId: 'SHOP_A', destinationShopId: 'SHOP_B', sendQuantityReference: '20 pcs' });
    expect(live.errors).toEqual([]);
  }, 15000);

  it('syncs edited 10 box to all viewers and the other shop Incoming list, preserving requested 20 pcs', async () => {
    const live = observe();
    const createdAt = await postFromB();
    asUser(staff[0]);
    await markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    await updateRequirementSendQuantity('SHOP_B_product_test', 'quantity', '10', createdAt);
    asUser(staff[1]);
    await updateRequirementSendQuantity('SHOP_B_product_test', 'unit', 'box', createdAt);
    await expect.poll(() => viewers.map((uid) => live.state.get(uid)!.toSend[0]?.sendQuantityReference)).toEqual(['10 box', '10 box', '10 box', '10 box']);
    asUser(staff[2]);
    await markRequirementSent('SHOP_B_product_test');
    await expect.poll(() => viewers.map((uid) => live.state.get(uid)!.incoming[0]?.sendQuantityReference)).toEqual(['10 box', '10 box', '10 box', '10 box']);
    asUser('staff-b');
    expect((await getDoc(doc(session.db, path))).data()).toMatchObject({ status: 'incoming', quantityReference: '20 pcs', sendQuantityReference: '10 box' });
    await expect(updateRequirementSendQuantity('SHOP_B_product_test', 'quantity', '2', createdAt)).rejects.toThrow('To Send');
    expect(live.errors).toEqual([]);
  }, 15000);

  it('keeps both parts when two Staff concurrently edit quantity and unit', async () => {
    const createdAt = await postFromB();
    asUser(staff[0]); await markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    const quantity = updateRequirementSendQuantity('SHOP_B_product_test', 'quantity', '10', createdAt);
    asUser(staff[1]);
    const unit = updateRequirementSendQuantity('SHOP_B_product_test', 'unit', 'box', createdAt);
    await Promise.all([quantity, unit]);
    expect((await getDoc(doc(session.db, path))).data()!.sendQuantityReference).toBe('10 box');
  }, 15000);

  it('lets only one competing available/not available response win', async () => {
    const createdAt = await postFromB();
    asUser(staff[0]); const accept = markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    asUser(staff[1]); const decline = declineOtherShopRequirement('SHOP_B_product_test', 'SHOP_A', createdAt);
    const results = await Promise.allSettled([accept, decline]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const data = (await getDoc(doc(session.db, path))).data()!;
    expect(data.status === 'to_send' ? !data.unavailableByShopId : data.unavailableByShopId === 'SHOP_A').toBe(true);
  }, 15000);

  it('preserves a decline after reloading and rejects stale responses against a replacement', async () => {
    const createdAt = await postFromB();
    asUser(staff[0]); await declineOtherShopRequirement('SHOP_B_product_test', 'SHOP_A', createdAt);
    asUser(staff[1]);
    await expect(markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt)).rejects.toThrow('already');
    const live = observe();
    await expect.poll(() => live.state.get(staff[2])!.required[0]?.unavailableByShopId).toBe('SHOP_A');
    expect(live.visible()).toEqual([0, 0, 0, 0]);
    asUser('admin'); await deleteDoc(doc(session.db, path));
    await postFromB();
    await expect.poll(live.visible).toEqual([1, 1, 1, 1]);
    asUser(staff[0]);
    await expect(declineOtherShopRequirement('SHOP_B_product_test', 'SHOP_A', createdAt)).rejects.toThrow('replaced');
    expect(live.errors).toEqual([]);
  }, 15000);

  it('returns cancelled To Send stock to company ordering, hidden from the whole supplying shop', async () => {
    const live = observe();
    const createdAt = await postFromB();
    asUser(staff[0]); await markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    await updateRequirementSendQuantity('SHOP_B_product_test', 'quantity', '10', createdAt);
    asUser(staff[1]); await markRequirementNotAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    await expect.poll(() => viewers.map((uid) => live.state.get(uid)!.required[0]?.unavailableByShopId)).toEqual(['SHOP_A', 'SHOP_A', 'SHOP_A', 'SHOP_A']);
    expect(live.visible()).toEqual([0, 0, 0, 0]);
    expect((await getDoc(doc(session.db, path))).data()!.sendQuantityReference).toBeUndefined();
    expect(live.errors).toEqual([]);
  }, 15000);
});

describe('response and sending quantity access controls', () => {
  const declinePatch = (overrides = {}) => ({ unavailableByShopId: 'SHOP_A', unavailableBy: staff[0], unavailableAt: now(), updatedAt: now(), ...overrides });
  it('blocks wrong-shop responses, forged identity, timestamps, partial metadata and arbitrary changes', async () => {
    await postFromB();
    await assertFails(updateDoc(doc(asUser('staff-b'), path), declinePatch({ unavailableBy: 'staff-b' })));
    const reference = doc(asUser(staff[0]), path);
    await assertFails(updateDoc(reference, declinePatch({ unavailableBy: staff[1] })));
    await assertFails(updateDoc(reference, declinePatch({ unavailableAt: Timestamp.fromMillis(1) })));
    await assertFails(updateDoc(reference, { unavailableByShopId: 'SHOP_A', updatedAt: now() }));
    await assertFails(updateDoc(reference, declinePatch({ quantityReference: '999 pcs' })));
    await assertFails(updateDoc(reference, declinePatch({ unavailableBy: 'x'.repeat(161) })));
    await declineOtherShopRequirement('SHOP_B_product_test', 'SHOP_A');
    await assertFails(updateDoc(doc(asUser(staff[1]), path), declinePatch({ unavailableBy: staff[1] })));
  }, 15000);

  it('limits sending quantity edits to the supplying shop in To Send', async () => {
    const createdAt = await postFromB();
    const reference = doc(asUser(staff[0]), path);
    await assertFails(updateDoc(reference, { sendQuantityReference: '10 box', updatedAt: now() }));
    await markRequirementAvailable('SHOP_B_product_test', 'SHOP_A', createdAt);
    await assertFails(updateDoc(doc(asUser('staff-b'), path), { sendQuantityReference: '10 box', updatedAt: now() }));
    asUser(staff[1]);
    await updateRequirementSendQuantity('SHOP_B_product_test', 'quantity', '10', createdAt);
    await assertFails(updateDoc(doc(session.db, path), { sendQuantityReference: '', updatedAt: now() }));
    await assertFails(updateDoc(doc(session.db, path), { sendQuantityReference: 'x'.repeat(41), updatedAt: now() }));
    await assertFails(updateDoc(doc(session.db, path), { sendQuantityReference: '10 box', quantityReference: '1', updatedAt: now() }));
    await markRequirementSent('SHOP_B_product_test');
    await assertFails(updateDoc(doc(session.db, path), { sendQuantityReference: '1 box', updatedAt: now() }));
  }, 15000);
});
