import { describe, expect, it } from 'vitest';
import type { Requirement } from '../types';
import { isOtherShopRequirementVisible } from './requirementVisibility';

const required = { requestingShopId: 'SHOP_B', status: 'required' } as Requirement;
describe('shared other-shop visibility', () => {
  it('shows unanswered requirements to the supplying shop', () => {
    expect(isOtherShopRequirementVisible(required, 'SHOP_A')).toBe(true);
    expect(isOtherShopRequirementVisible(required, 'SHOP_B')).toBe(false);
  });
  it('hides a shop-wide decline for every viewer using that shop', () => {
    expect(isOtherShopRequirementVisible({ ...required, unavailableByShopId: 'SHOP_A' }, 'SHOP_A')).toBe(false);
  });
  it('hides accepted requirements from Required and leaves replacements visible', () => {
    expect(isOtherShopRequirementVisible({ ...required, status: 'to_send' }, 'SHOP_A')).toBe(false);
    expect(isOtherShopRequirementVisible(required, 'SHOP_A')).toBe(true);
  });
});
