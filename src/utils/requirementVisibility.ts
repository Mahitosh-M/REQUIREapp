import type { Requirement, ShopId } from '../types';

// Both Staff and Admin use the same shop response from the live requirement.
export const isOtherShopRequirementVisible = (requirement: Requirement, shopId: ShopId | null) => (
  Boolean(shopId)
  && requirement.status === 'required'
  && requirement.requestingShopId !== shopId
  && requirement.unavailableByShopId !== shopId
);
