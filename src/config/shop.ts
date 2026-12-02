export type ProductKind = 'gems' | 'starter' | 'noads' | 'income2' | 'skin';

export interface ProductDef {
  id: string;
  kind: ProductKind;
  /** Consumable products are consumed after the grant is saved. */
  consumable: boolean;
  gems?: number;
  icon: string;
}

export const PRODUCTS: ProductDef[] = [
  { id: 'gems_100', kind: 'gems', consumable: true, gems: 100, icon: 'gem' },
  { id: 'gems_500', kind: 'gems', consumable: true, gems: 500, icon: 'gem' },
  { id: 'gems_1200', kind: 'gems', consumable: true, gems: 1200, icon: 'gem' },
  { id: 'gems_3000', kind: 'gems', consumable: true, gems: 3000, icon: 'gem' },
  { id: 'gems_7500', kind: 'gems', consumable: true, gems: 7500, icon: 'gem' },
  { id: 'starter_pack', kind: 'starter', consumable: true, gems: 300, icon: 'gift' },
  { id: 'no_ads', kind: 'noads', consumable: false, icon: 'noads' },
  { id: 'permanent_income_x2', kind: 'income2', consumable: false, icon: 'star' },
  { id: 'premium_factory_skin', kind: 'skin', consumable: false, icon: 'skin' },
];

export const PRODUCT_BY_ID: Record<string, ProductDef> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

/** Gem shop (soft premium spending, all optional). */
export const GEM_OFFERS = [
  { id: 'boost_income', cost: 20, icon: 'star' },
  { id: 'boost_overclock', cost: 15, icon: 'gear' },
  { id: 'boost_automerge', cost: 15, icon: 'merge' },
  { id: 'cash_pack', cost: 30, icon: 'cash' },
  { id: 'coin_pack', cost: 40, icon: 'coinplus' },
] as const;
