// Rough build-cost estimate from areas and user-editable rates (CAD per sq ft). A planning guide, not a quote. Land excluded.
import { DEFAULT_COST } from './plan.js';
export const TIERS = { mid: 'Mid-range', high: 'High-end', luxury: 'Luxury' };
export const RANGE = 0.25;

export function estimate(model, cost = DEFAULT_COST) {
  const rate = cost.rates[cost.tier] ?? DEFAULT_COST.rates.mid;
  const mainHard = model.living * rate, garageHard = model.garageA * cost.garageRate;
  const hard = mainHard + garageHard, allIn = hard * cost.soft;
  return { rate, mainHard, garageHard, hard, soft: cost.soft, allIn, low: allIn * (1 - RANGE), high: allIn * (1 + RANGE), perSf: model.living ? allIn / model.living : 0 };
}
