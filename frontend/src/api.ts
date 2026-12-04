import type {
  BonusConfig,
  BonusTaxMode,
  HikeConfig,
  MonthlyInputRow,
  PFMode,
  SimulateResponse,
  SurchargeMode,
} from './types';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export async function generateMonthlyInputs(params: {
  base_ctc: number;
  pf_mode: PFMode;
  custom_pf: number;
  hikes: HikeConfig[];
  bonuses: BonusConfig[];
}): Promise<MonthlyInputRow[]> {
  const res = await fetch(`${API_BASE}/generate-inputs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base_ctc: params.base_ctc,
      pf_mode: params.pf_mode,
      custom_pf: params.custom_pf,
      hikes: params.hikes.map((h) => ({ month: h.month, mode: h.mode, value: h.value })),
      bonuses: params.bonuses.map((b) => ({ month: b.month, mode: b.mode, value: b.value })),
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to generate inputs: ${res.status}`);
  }
  const data = await res.json();
  return data.rows;
}

export async function simulatePayroll(params: {
  monthly_inputs: MonthlyInputRow[];
  standard_deduction: number;
  nps_80ccd2_annual: number;
  bonus_tax_mode: BonusTaxMode;
  surcharge_mode: SurchargeMode;
}): Promise<SimulateResponse> {
  const res = await fetch(`${API_BASE}/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error(`Simulation failed: ${res.status}`);
  }
  return res.json();
}
