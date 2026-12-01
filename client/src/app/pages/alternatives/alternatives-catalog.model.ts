export interface AlternativeCard {
  id?: number;
  title: string;
  price: number;
  quantity: number;
  description?: string | null;
  icon?: string | null;
  unit?: string | null;
}

export interface AlternativesCatalog {
  totalLost: number;
  items: readonly AlternativeCard[];
}
