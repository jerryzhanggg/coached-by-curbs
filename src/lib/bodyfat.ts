/**
 * US Navy circumference method for men (inches):
 *   BF% = 86.010 × log10(waist − neck) − 70.041 × log10(height) + 36.76
 * Waist is measured at the navel. Shown as a ±2% range, since tape estimates are good for trends,
 * not exact numbers.
 */
export function navyBodyFat(waist: number | null, neck: number | null, height: number | null): number | null {
  if (!waist || !neck || !height || waist <= neck) return null
  const bf = 86.01 * Math.log10(waist - neck) - 70.041 * Math.log10(height) + 36.76
  return Number.isFinite(bf) ? Math.max(2, Math.min(60, bf)) : null
}

export const MARGIN = 2

/** Fat and lean mass in pounds from body weight and a body-fat percentage. */
export function masses(weight: number | null, bf: number | null) {
  if (!weight || bf === null) return null
  const fat = (weight * bf) / 100
  return { fat, lean: weight - fat }
}
