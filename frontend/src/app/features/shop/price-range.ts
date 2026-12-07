export interface SliderRange {
  min: number;
  max: number;
  step: number;
}

/**
 * The price slider's ends and step for a category whose products cost from `cheapest` to `dearest`.
 * The step grows with the spread ($1 for cables, $10 for laptops) so the handles land on round prices,
 * and the ends are rounded outwards to that step so every product stays inside the range.
 */
export function sliderRange(cheapest: number, dearest: number): SliderRange {
  const spread = dearest - cheapest;
  const step = spread <= 200 ? 1 : spread <= 1000 ? 5 : spread <= 5000 ? 10 : 50;
  return {
    min: Math.floor(cheapest / step) * step,
    max: Math.ceil(dearest / step) * step,
    step,
  };
}
