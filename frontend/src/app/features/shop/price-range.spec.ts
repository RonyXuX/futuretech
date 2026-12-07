import { sliderRange } from './price-range';

describe('sliderRange (the price slider\'s ends and step)', () => {
  it('cheap things move in $1 steps', () => {
    expect(sliderRange(9.99, 149.99)).toEqual({ min: 9, max: 150, step: 1 });
  });

  it('parts move in $5 steps, ends rounded outwards so every product fits', () => {
    expect(sliderRange(54.99, 699.99)).toEqual({ min: 50, max: 700, step: 5 });
  });

  it('laptops and desktops move in $10 steps', () => {
    expect(sliderRange(499, 3899.99)).toEqual({ min: 490, max: 3900, step: 10 });
  });

  it('a very wide spread moves in $50 steps', () => {
    expect(sliderRange(4.99, 6999)).toEqual({ min: 0, max: 7000, step: 50 });
  });
});
