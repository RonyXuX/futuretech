import { CompatibilityReport } from '../../core/models/forge';
import { ProductType } from '../../core/models/product';
import { RULE_CHECKS, ruleStates } from './rule-checks';

function report(overrides: Partial<CompatibilityReport> = {}): CompatibilityReport {
  return { compatible: true, complete: false, errors: [], warnings: [], missingParts: [], estimatedWattage: null,
    totalPrice: 0, ...overrides };
}

function stateOf(label: string, types: ProductType[], r: CompatibilityReport | null): string {
  return ruleStates(new Set(types), r)[RULE_CHECKS.findIndex((c) => c.label === label)];
}

describe('rule checks (the builder\'s checklist)', () => {
  it('covers all 10 backend rules exactly once', () => {
    const rules = RULE_CHECKS.flatMap((c) => c.rules).sort();
    expect(rules).toEqual(['CASE_SIZE', 'COOLER_HEIGHT', 'COOLER_SOCKET', 'GPU_LENGTH', 'PSU_SIZE', 'PSU_WATTAGE',
      'RADIATOR_FIT', 'RAM_SLOTS', 'RAM_TYPE', 'SOCKET']);
  });

  it('waits until both parts a rule compares are in the build, and until there is a report', () => {
    expect(stateOf('CPU socket', ['CPU'], report())).toBe('waiting');
    expect(stateOf('CPU socket', ['CPU', 'MOTHERBOARD'], null)).toBe('waiting');
    expect(stateOf('CPU socket', ['CPU', 'MOTHERBOARD'], report())).toBe('ok');
  });

  it('a problem or warning from that rule colors its row; other rules are not affected', () => {
    const types: ProductType[] = ['CPU', 'MOTHERBOARD', 'PSU', 'COOLER', 'CASE'];
    const r = report({
      errors: [{ rule: 'SOCKET', severity: 'ERROR', message: 'no fit', productIds: [1, 2] }],
      warnings: [{ rule: 'PSU_WATTAGE', severity: 'WARNING', message: 'little headroom', productIds: [5] },
        { rule: 'RADIATOR_FIT', severity: 'WARNING', message: 'tight', productIds: [6, 7] }],
    });
    expect(stateOf('CPU socket', types, r)).toBe('error');
    expect(stateOf('Power supply wattage', types, r)).toBe('warning');
    expect(stateOf('Cooler fits the case', types, r)).toBe('warning');
    expect(stateOf('Cooler fits the CPU', types, r)).toBe('ok');
  });
});
