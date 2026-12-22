import type { Recipe } from '../types';
import { isQualitativeUnit } from '../constants';

export function readLocal<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}

export function legacyPlan(): Record<string, string> {
  const value = readLocal<unknown>('sabor-plan-v1', {});
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, id]) => typeof id === 'string' && id.trim().length > 0)) as Record<string, string>;
}

export type ShoppingState = { recipeIds: string[]; checked: string[] };
export const SHOPPING_KEY = 'sabor-shopping-v2';

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
}

export function initialShopping(): ShoppingState {
  const saved = readLocal<ShoppingState | null>(SHOPPING_KEY, null);
  if (saved && Array.isArray(saved.recipeIds)) return { recipeIds: strings(saved.recipeIds), checked: strings(saved.checked) };
  // Migrate the old shopping list without changing or deleting the saved weekly plan.
  return { recipeIds: Object.values(legacyPlan()), checked: strings(readLocal<unknown>('sabor-shopping-checked-v1', [])) };
}

export function aggregateIngredients(recipeIds: string[], recipes: Recipe[]) {
  const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const totals = new Map<string, { name: string; unit: string; amount: number }>();
  for (const id of recipeIds) {
    for (const ingredient of byId.get(id)?.he?.ingredients || []) {
      if (typeof ingredient.name !== 'string' || !ingredient.name.trim() || !Number.isFinite(ingredient.amount) || ingredient.amount < 0) continue;
      const key = ingredient.name.trim().toLowerCase() + '|' + ingredient.unit;
      const previous = totals.get(key);
      totals.set(key, { name: ingredient.name.trim(), unit: ingredient.unit, amount: isQualitativeUnit(ingredient.unit) ? 0 : (previous?.amount || 0) + ingredient.amount });
    }
  }
  return [...totals.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, 'he'));
}
