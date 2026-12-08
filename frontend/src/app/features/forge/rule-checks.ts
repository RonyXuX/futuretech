import { CompatibilityReport } from '../../core/models/forge';
import { ProductType } from '../../core/models/product';

/** One row of the builder's "Rule checks" list. */
export interface RuleCheck {
  label: string;
  /** the backend rule names (Issue.rule) this row stands for */
  rules: string[];
  /** a rule only compares parts once both kinds are in the build (it skips itself before that) */
  needs: [ProductType, ProductType];
}

export type RuleState = 'waiting' | 'ok' | 'warning' | 'error';

/**
 * The 10 backend rules (forge/rules) as 9 rows. Cooler height (air coolers) and radiator fit (liquid
 * coolers) share a row: the builder doesn't know a cooler's kind, and only one of the two ever applies.
 */
export const RULE_CHECKS: RuleCheck[] = [
  { label: 'CPU socket', rules: ['SOCKET'], needs: ['CPU', 'MOTHERBOARD'] },
  { label: 'Memory type', rules: ['RAM_TYPE'], needs: ['MOTHERBOARD', 'RAM'] },
  { label: 'RAM slots and capacity', rules: ['RAM_SLOTS'], needs: ['MOTHERBOARD', 'RAM'] },
  { label: 'Power supply wattage', rules: ['PSU_WATTAGE'], needs: ['CPU', 'PSU'] },
  { label: 'Motherboard fits the case', rules: ['CASE_SIZE'], needs: ['MOTHERBOARD', 'CASE'] },
  { label: 'Graphics card length', rules: ['GPU_LENGTH'], needs: ['GPU', 'CASE'] },
  { label: 'Power supply size', rules: ['PSU_SIZE'], needs: ['PSU', 'CASE'] },
  { label: 'Cooler fits the CPU', rules: ['COOLER_SOCKET'], needs: ['CPU', 'COOLER'] },
  { label: 'Cooler fits the case', rules: ['COOLER_HEIGHT', 'RADIATOR_FIT'], needs: ['COOLER', 'CASE'] },
];

/**
 * What each row shows. A row only turns green once the parts it compares are both in the build AND the
 * report is about these parts, so an empty build never looks "all fine".
 */
export function ruleStates(types: Set<ProductType>, report: CompatibilityReport | null): RuleState[] {
  return RULE_CHECKS.map((check) => {
    if (!report || !check.needs.every((t) => types.has(t))) {
      return 'waiting';
    }
    const about = (issues: { rule: string }[]) => issues.some((i) => check.rules.includes(i.rule.toUpperCase()));
    if (about(report.errors)) {
      return 'error';
    }
    return about(report.warnings) ? 'warning' : 'ok';
  });
}
