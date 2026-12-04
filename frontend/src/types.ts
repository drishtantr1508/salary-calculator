export type PFMode = 'min_3000_or_12' | '1800' | '3000' | '12_pct' | 'custom';
export type BonusTaxMode = 'upfront' | 'spread';
export type SurchargeMode = 'statutory' | 'flat_25';

export interface HikeConfig {
  id: string;
  mode: 'pct' | 'absolute';
  pct_val: number;
  abs_val: number;
  value: number;
  month: number; // 1-12
}

export interface BonusConfig {
  id: string;
  mode: 'absolute' | 'pct';
  abs_val: number;
  pct_val: number;
  value: number;
  month: number; // 1-12
}

export interface MonthlyInputRow {
  month_index: number;
  month: string;
  annual_ctc: number;
  pf_contribution: number;
  bonus: number;
  prof_tax: number;
  notes: string;
}

export interface MonthlyPayslip {
  month_name: string;
  month_index: number;
  is_actual: boolean;
  annual_ctc_active: number;
  monthly_ctc: number;
  basic: number;
  hra: number;
  special_allowance: number;
  employer_pf: number;
  gratuity: number;
  bonus: number;
  gross_salary: number;
  employee_pf: number;
  professional_tax: number;
  monthly_tds: number;
  total_deductions: number;
  net_in_hand: number;
  cumulative_gross: number;
  cumulative_tds_paid: number;
  cumulative_net_in_hand: number;
  projected_annual_gross: number;
  projected_annual_tax: number;
  months_remaining: number;
  note: string;
}

export interface AnnualTaxResult {
  taxable_income: number;
  base_tax: number;
  rebate_87a: number;
  surcharge: number;
  cess: number;
  total_tax: number;
}

export interface FinancialYearSimulation {
  monthly_payslips: MonthlyPayslip[];
  total_annual_ctc_received: number;
  total_annual_gross: number;
  total_annual_bonus: number;
  total_annual_employee_pf: number;
  total_annual_professional_tax: number;
  total_annual_tds: number;
  total_annual_net_in_hand: number;
  final_tax_result: AnnualTaxResult;
  effective_tax_rate_on_gross: number;
}

export interface NaiveComparisonRow {
  month: string;
  actual_tds: number;
  naive_tds: number;
  difference: number;
  actual_net: number;
  naive_net: number;
}

export interface SimulateResponse {
  simulation: FinancialYearSimulation;
  naive_comparison: NaiveComparisonRow[];
}
