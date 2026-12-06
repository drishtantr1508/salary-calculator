import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Moon, Plus, RefreshCw, Sun, X } from 'lucide-react';
import { generateMonthlyInputs, simulatePayroll } from './api';
import { TrajectoryChart } from './components/TrajectoryChart';
import type {
  BonusConfig,
  BonusTaxMode,
  HikeConfig,
  MonthlyInputRow,
  NaiveComparisonRow,
  PFMode,
  SimulateResponse,
  SurchargeMode,
} from './types';
import { triggerHaptic } from './utils/haptics';

const SHORT_MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

const HIKE_PCT_PRESETS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 25, 28, 30, 35, 40, 45, 50, 60, 70, 75,
  80, 90, 100, 125, 150, 200,
];

const HIKE_CTC_PRESETS = [
  300000, 400000, 500000, 600000, 700000, 800000, 900000, 1000000, 1100000, 1200000, 1300000, 1400000, 1500000,
  1600000, 1700000, 1800000, 1900000, 2000000, 2100000, 2200000, 2300000, 2400000, 2500000, 2600000, 2700000, 2800000,
  3000000, 3200000, 3500000, 3800000, 4000000, 4500000, 5000000, 5500000, 6000000, 7000000, 7500000, 8000000, 9000000,
  10000000, 12500000, 15000000, 20000000,
];

const BONUS_ABS_PRESETS = [
  10000, 20000, 25000, 30000, 40000, 50000, 60000, 75000, 100000, 125000, 150000, 175000, 200000, 250000, 300000,
  350000, 400000, 500000, 600000, 700000, 750000, 800000, 1000000, 1200000, 1500000, 2000000, 2500000, 3000000,
  5000000,
];

const BONUS_PCT_PRESETS = [
  1, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10, 12, 12.5, 15, 18, 20, 22.5, 25, 30, 35, 40, 50, 75, 100,
];

function formatHikePct(val: number): string {
  return Number.isInteger(val) ? `+${val}%` : `+${val.toFixed(1)}%`;
}

function formatHikeCtc(val: number): string {
  const lakhs = val / 100_000;
  if (lakhs >= 100) {
    const cr = lakhs / 100;
    return `₹${cr.toFixed(2).replace(/\.00$/, '')} Cr`;
  }
  return `₹${lakhs.toFixed(1).replace(/\.0$/, '')}L`;
}

function formatBonusAbs(val: number): string {
  if (val >= 100_000) {
    const lakhs = val / 100_000;
    return `₹${lakhs.toFixed(1).replace(/\.0$/, '')}L`;
  }
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

function formatBonusPct(val: number): string {
  return Number.isInteger(val) ? `${val}% CTC` : `${val.toFixed(1)}% CTC`;
}

function formatINR(val: number, decimals = 0): string {
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 9);
}

type EditableField = 'annual_ctc' | 'pf_contribution' | 'bonus' | 'notes';

export default function App() {
  // Left panel configuration state
  const [baseCtcText, setBaseCtcText] = useState<string>('15');
  const [pfMode, setPfMode] = useState<PFMode>('min_3000_or_12');
  const [customPf, setCustomPf] = useState<number>(3000);
  const [hikes, setHikes] = useState<HikeConfig[]>([]);
  const [bonuses, setBonuses] = useState<BonusConfig[]>([]);
  const [openBonusMenuId, setOpenBonusMenuId] = useState<string | null>(null);

  // Advanced tax settings
  const [advOpen, setAdvOpen] = useState<boolean>(false);
  const [standardDeduction, setStandardDeduction] = useState<number>(75000);
  const [nps80ccd2, setNps80ccd2] = useState<number>(0);
  const [surchargeMode, setSurchargeMode] = useState<SurchargeMode>('statutory');
  const [bonusTaxMode, setBonusTaxMode] = useState<BonusTaxMode>('upfront');

  // Monthly editable table + simulation result
  const [monthlyInputs, setMonthlyInputs] = useState<MonthlyInputRow[]>([]);
  const [simData, setSimData] = useState<SimulateResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Lower tabs & inspector
  const [activeTab, setActiveTab] = useState<'chart' | 'inspector' | 'comparison'>('chart');
  const [inspectMonthIdx, setInspectMonthIdx] = useState<number>(1);
  const [zeroTaxModalDismissed, setZeroTaxModalDismissed] = useState<boolean>(false);

  // Drag-to-fill state for editable grid cells
  const [dragFill, setDragFill] = useState<{
    field: EditableField;
    startRow: number;
    endRow: number;
    value: number | string;
  } | null>(null);

  const simDebounceRef = useRef<number | null>(null);

  const runSimulation = useCallback(
    async (
      inputs: MonthlyInputRow[],
      stdDed = standardDeduction,
      nps = nps80ccd2,
      bMode = bonusTaxMode,
      sMode = surchargeMode
    ) => {
      if (inputs.length === 0) return;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const result = await simulatePayroll({
          monthly_inputs: inputs,
          standard_deduction: stdDed,
          nps_80ccd2_annual: nps,
          bonus_tax_mode: bMode,
          surcharge_mode: sMode,
        });
        setSimData(result);
        if (result.simulation.total_annual_tds > 0) {
          setZeroTaxModalDismissed(false);
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to run simulation');
      } finally {
        setIsLoading(false);
      }
    },
    [standardDeduction, nps80ccd2, bonusTaxMode, surchargeMode]
  );

  const applyConfigToTable = useCallback(async () => {
    triggerHaptic('click');
    setIsLoading(true);
    setErrorMsg(null);
    const parsedCtc = parseFloat(baseCtcText);
    const safeCtc = Number.isFinite(parsedCtc) && parsedCtc > 0 ? parsedCtc : 1;
    try {
      const rows = await generateMonthlyInputs({
        base_ctc: safeCtc * 100_000,
        pf_mode: pfMode,
        custom_pf: customPf,
        hikes,
        bonuses,
      });
      setMonthlyInputs(rows);
      await runSimulation(rows);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate monthly inputs');
      setIsLoading(false);
    }
  }, [baseCtcText, pfMode, customPf, hikes, bonuses, runSimulation]);

  // Initial load
  useEffect(() => {
    applyConfigToTable();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-run simulation whenever advanced tax settings change
  useEffect(() => {
    if (monthlyInputs.length > 0) {
      runSimulation(monthlyInputs, standardDeduction, nps80ccd2, bonusTaxMode, surchargeMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standardDeduction, nps80ccd2, bonusTaxMode, surchargeMode]);

  // Handle cell edits with debounced backend recalculation
  const updateCell = (rowIdx: number, field: EditableField, value: number | string) => {
    setMonthlyInputs((prev) => {
      const next = prev.map((row, idx) => (idx === rowIdx ? { ...row, [field]: value } : row));
      if (simDebounceRef.current) window.clearTimeout(simDebounceRef.current);
      simDebounceRef.current = window.setTimeout(() => {
        runSimulation(next);
      }, 280);
      return next;
    });
  };

  // Drag-to-fill mouse/touch tracking & completion
  useEffect(() => {
    if (!dragFill) return;
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      e.preventDefault();
      const touch = e.touches[0];
      const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
      const cell = el?.closest('[data-fill-row]') as HTMLElement | null;
      if (cell) {
        const rowAttr = cell.getAttribute('data-fill-row');
        const fieldAttr = cell.getAttribute('data-fill-field');
        if (rowAttr !== null && fieldAttr === dragFill.field) {
          const nextRow = parseInt(rowAttr, 10);
          if (!Number.isNaN(nextRow) && nextRow !== dragFill.endRow) {
            setDragFill((prev) => (prev ? { ...prev, endRow: nextRow } : null));
          }
        }
      }
    };
    const handleUp = () => {
      const { field, startRow, endRow, value } = dragFill;
      const minR = Math.min(startRow, endRow);
      const maxR = Math.max(startRow, endRow);
      if (minR !== maxR) {
        triggerHaptic('tick');
        setMonthlyInputs((prev) => {
          const next = prev.map((row, idx) =>
            idx >= minR && idx <= maxR ? { ...row, [field]: value } : row
          );
          runSimulation(next);
          return next;
        });
      }
      setDragFill(null);
    };
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchend', handleUp);
    window.addEventListener('touchcancel', handleUp);
    return () => {
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchend', handleUp);
      window.removeEventListener('touchcancel', handleUp);
    };
  }, [dragFill, runSimulation]);

  const handleExportCSV = () => {
    if (!simData) return;
    triggerHaptic('click');
    const headers = [
      'Month',
      'Active CTC (LPA)',
      'Monthly CTC',
      'Basic Pay',
      'HRA',
      'Special Allowance',
      'Bonus',
      'Gross Salary',
      'Employee PF',
      'Prof. Tax (PT)',
      'Monthly TDS',
      'Total Deductions',
      'Net In-Hand',
      'Cumulative Gross',
      'Cumulative TDS',
      'Cumulative Net',
      'Months Left',
      'Notes',
    ];
    const csvRows = [headers.join(',')];
    for (const p of simData.simulation.monthly_payslips) {
      const vals = [
        p.month_name,
        (p.annual_ctc_active / 100_000).toFixed(2),
        p.monthly_ctc,
        p.basic,
        p.hra,
        p.special_allowance,
        p.bonus,
        p.gross_salary,
        p.employee_pf,
        p.professional_tax,
        p.monthly_tds,
        p.total_deductions,
        p.net_in_hand,
        p.cumulative_gross,
        p.cumulative_tds_paid,
        p.cumulative_net_in_hand,
        p.months_remaining,
        `"${(p.note || '').replace(/"/g, '""')}"`,
      ];
      csvRows.push(vals.join(','));
    }
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'monthly_payslips.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const sim = simData?.simulation;
  const naiveRows: NaiveComparisonRow[] = simData?.naive_comparison || [];
  const selectedPayslip = useMemo(
    () => sim?.monthly_payslips.find((p) => p.month_index === inspectMonthIdx) || sim?.monthly_payslips[0] || null,
    [sim, inspectMonthIdx]
  );

  const showZeroTaxModal = Boolean(sim && sim.total_annual_tds === 0 && !zeroTaxModalDismissed);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('salary_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const toggleTheme = () => {
    triggerHaptic('tick');
    setIsDark((prev) => {
      const next = !prev;
      localStorage.setItem('salary_theme', next ? 'dark' : 'light');
      return next;
    });
  };

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="app-header">
        <div>
          <h1 className="app-title">INDIAN SALARY &amp; TDS SIMULATOR</h1>
          <div className="app-sub">Indian New Tax Regime • Budget 2024 • Section 192 Engine</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="sync-badge">{isLoading ? 'Calculating…' : '● Python Engine Live'}</div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={toggleTheme}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="zero-tax-banner" style={{ borderLeftColor: '#ef4444' }}>
          <span>{errorMsg}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => runSimulation(monthlyInputs)}>
            Retry
          </button>
        </div>
      )}

      {/* Main Side-by-Side Layout */}
      <div className="main-grid">
        {/* LEFT PANEL */}
        <aside>
          <h2 className="section-heading">Compensation Setup</h2>

          <div className="field-group">
            <label className="field-label" htmlFor="base-ctc-input">
              Annual Base CTC (in Lakhs ₹)
            </label>
            <input
              id="base-ctc-input"
              type="text"
              inputMode="decimal"
              value={baseCtcText}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                  setBaseCtcText(raw);
                }
              }}
              onBlur={() => {
                if (!baseCtcText || parseFloat(baseCtcText) <= 0) {
                  setBaseCtcText('1');
                }
              }}
              placeholder="e.g. 15"
              className="text-input mono-num"
            />
            <div className="field-help">Recurring annual salary package (excluding ESOPs and bonuses).</div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="pf-select">
              Provident Fund (PF) Preset
            </label>
            <select
              id="pf-select"
              value={pfMode}
              onChange={(e) => {
                triggerHaptic('tick');
                setPfMode(e.target.value as PFMode);
              }}
              className="select-input"
            >
              <option value="min_3000_or_12">min(₹3,000, 12% Basic) — Default</option>
              <option value="1800">₹1,800 / month</option>
              <option value="3000">₹3,000 / month</option>
              <option value="12_pct">12% of Monthly Basic</option>
              <option value="custom">Custom Monthly Amount</option>
            </select>
          </div>

          {pfMode === 'custom' && (
            <div className="field-group">
              <label className="field-label" htmlFor="custom-pf-input">
                Custom Monthly PF (₹)
              </label>
              <input
                id="custom-pf-input"
                type="number"
                min={0}
                max={100000}
                step={100}
                value={customPf}
                onChange={(e) => setCustomPf(parseFloat(e.target.value) || 0)}
                className="text-input mono-num"
              />
            </div>
          )}

          <hr className="panel-divider" />

          {/* Appraisals / Hikes */}
          <div className="builder-header">
            <span className="builder-title">Appraisals / Hikes</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                triggerHaptic('click');
                setHikes((prev) => [
                  ...prev,
                  { id: uid(), mode: 'pct', pct_val: 10, abs_val: 2000000, value: 10, month: 10 },
                ]);
              }}
            >
              <Plus size={13} /> Add Hike
            </button>
          </div>

          {hikes.length === 0 ? (
            <div className="builder-empty">No hikes added.</div>
          ) : (
            hikes.map((h) => (
              <div key={h.id} className="builder-row">
                <select
                  className="select-input"
                  value={h.mode}
                  onChange={(e) => {
                    triggerHaptic('tick');
                    const nextMode = e.target.value as 'pct' | 'absolute';
                    setHikes((prev) =>
                      prev.map((item) =>
                        item.id === h.id
                          ? { ...item, mode: nextMode, value: nextMode === 'pct' ? item.pct_val : item.abs_val }
                          : item
                      )
                    );
                  }}
                >
                  <option value="pct">% Hike</option>
                  <option value="absolute">₹ CTC</option>
                </select>

                {h.mode === 'pct' ? (
                  <select
                    className="select-input"
                    value={h.pct_val}
                    onChange={(e) => {
                      triggerHaptic('tick');
                      const v = parseFloat(e.target.value);
                      setHikes((prev) =>
                        prev.map((item) => (item.id === h.id ? { ...item, pct_val: v, value: v } : item))
                      );
                    }}
                  >
                    {HIKE_PCT_PRESETS.map((p) => (
                      <option key={p} value={p}>
                        {formatHikePct(p)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    className="select-input"
                    value={h.abs_val}
                    onChange={(e) => {
                      triggerHaptic('tick');
                      const v = parseFloat(e.target.value);
                      setHikes((prev) =>
                        prev.map((item) => (item.id === h.id ? { ...item, abs_val: v, value: v } : item))
                      );
                    }}
                  >
                    {HIKE_CTC_PRESETS.map((p) => (
                      <option key={p} value={p}>
                        {formatHikeCtc(p)}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  className="select-input"
                  value={h.month}
                  onChange={(e) => {
                    triggerHaptic('tick');
                    const m = parseInt(e.target.value, 10);
                    setHikes((prev) => prev.map((item) => (item.id === h.id ? { ...item, month: m } : item)));
                  }}
                >
                  {SHORT_MONTHS.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="btn-icon-danger"
                  title="Remove hike"
                  onClick={() => {
                    triggerHaptic('click');
                    setHikes((prev) => prev.filter((item) => item.id !== h.id));
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ))
          )}

          <hr className="panel-divider" />

          {/* Bonuses / Variables */}
          <div className="builder-header">
            <span className="builder-title">Bonuses / Variables</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                triggerHaptic('click');
                setBonuses((prev) => [
                  ...prev,
                  { id: uid(), mode: 'absolute', abs_val: 100000, pct_val: 10, value: 100000, month: 8 },
                ]);
              }}
            >
              <Plus size={13} /> Add Bonus
            </button>
          </div>

          {bonuses.length === 0 ? (
            <div className="builder-empty">No bonuses added.</div>
          ) : (
            bonuses.map((b) => (
              <div key={b.id} className="builder-row">
                <select
                  className="select-input"
                  value={b.mode}
                  onChange={(e) => {
                    triggerHaptic('tick');
                    const nextMode = e.target.value as 'absolute' | 'pct';
                    setBonuses((prev) =>
                      prev.map((item) =>
                        item.id === b.id
                          ? { ...item, mode: nextMode, value: nextMode === 'absolute' ? item.abs_val : item.pct_val }
                          : item
                      )
                    );
                  }}
                >
                  <option value="absolute">₹ Bonus</option>
                  <option value="pct">% Bonus</option>
                </select>

                <div className="combo-box">
                  <input
                    type="text"
                    inputMode="decimal"
                    className="text-input mono-num combo-input"
                    value={
                      b.mode === 'absolute'
                        ? (b.abs_val === 0 ? '' : String(b.abs_val))
                        : (b.pct_val === 0 ? '' : String(b.pct_val))
                    }
                    placeholder={b.mode === 'absolute' ? 'Amount ₹' : '% CTC'}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw !== '' && !/^\d*\.?\d*$/.test(raw)) return;
                      const num = raw === '' ? 0 : parseFloat(raw);
                      setBonuses((prev) =>
                        prev.map((item) =>
                          item.id === b.id
                            ? b.mode === 'absolute'
                              ? { ...item, abs_val: num, value: num }
                              : { ...item, pct_val: num, value: num }
                            : item
                        )
                      );
                    }}
                  />
                  <button
                    type="button"
                    className="combo-toggle"
                    title="Choose preset"
                    aria-label="Choose bonus preset"
                    onClick={() => {
                      triggerHaptic('tick');
                      setOpenBonusMenuId((prev) => (prev === b.id ? null : b.id));
                    }}
                  >
                    <ChevronDown size={14} />
                  </button>

                  {openBonusMenuId === b.id && (
                    <>
                      <div className="combo-backdrop" onClick={() => setOpenBonusMenuId(null)} />
                      <div className="combo-menu">
                        {(b.mode === 'absolute' ? BONUS_ABS_PRESETS : BONUS_PCT_PRESETS).map((p) => (
                          <button
                            key={p}
                            type="button"
                            className={`combo-option ${
                              (b.mode === 'absolute' ? b.abs_val : b.pct_val) === p ? 'selected' : ''
                            }`}
                            onClick={() => {
                              triggerHaptic('tick');
                              setBonuses((prev) =>
                                prev.map((item) =>
                                  item.id === b.id
                                    ? b.mode === 'absolute'
                                      ? { ...item, abs_val: p, value: p }
                                      : { ...item, pct_val: p, value: p }
                                    : item
                                )
                              );
                              setOpenBonusMenuId(null);
                            }}
                          >
                            {b.mode === 'absolute' ? formatBonusAbs(p) : formatBonusPct(p)}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <select
                  className="select-input"
                  value={b.month}
                  onChange={(e) => {
                    triggerHaptic('tick');
                    const m = parseInt(e.target.value, 10);
                    setBonuses((prev) => prev.map((item) => (item.id === b.id ? { ...item, month: m } : item)));
                  }}
                >
                  {SHORT_MONTHS.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="btn-icon-danger"
                  title="Remove bonus"
                  onClick={() => {
                    triggerHaptic('click');
                    setBonuses((prev) => prev.filter((item) => item.id !== b.id));
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ))
          )}

          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" onClick={applyConfigToTable}>
              Apply Config to Monthly Table →
            </button>
          </div>

          {/* Reality Check Card */}
          <div className="real-ctc-card">
            <div className="real-ctc-title">Reality of Your CTC</div>
            Advertised compensation packages often include inflated multi-year figures:
            <br />
            <span className="real-ctc-formula">
              e.g. ₹13L Base + ₹2L Bonus + ₹5L ESOPs over 4 yrs = &ldquo;20 LPA CTC&rdquo;
            </span>
            <br />• <b>Real Salary CTC is only ₹13 LPA</b>: Only this draws monthly salary.
            <br />• <b>Employer PF</b>: Deducted from CTC to determine Gross Salary.
            <br />• <b>TDS</b>: Taxed under Sec 192 after ₹75k Standard Deduction.
            <br />• <b>Bonuses</b>: One-time in joining or retention month.
            <br />• <b>ESOPs</b>: Vest over 4 years and do not fund monthly cashflow.
          </div>

          {/* Advanced Tax & TDS Settings */}
          <div className="expander">
            <button
              type="button"
              className="expander-header"
              onClick={() => {
                triggerHaptic('tick');
                setAdvOpen((v) => !v);
              }}
            >
              <span>Advanced Tax &amp; TDS Settings</span>
              {advOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {advOpen && (
              <div className="expander-body">
                <div className="field-group">
                  <label className="field-label">Standard Deduction (₹)</label>
                  <input
                    type="number"
                    min={0}
                    max={150000}
                    step={5000}
                    value={standardDeduction}
                    onChange={(e) => setStandardDeduction(parseFloat(e.target.value) || 0)}
                    className="text-input mono-num"
                  />
                </div>

                <div className="field-group">
                  <label className="field-label">Employer NPS 80CCD(2) Annual (₹)</label>
                  <input
                    type="number"
                    min={0}
                    max={500000}
                    step={10000}
                    value={nps80ccd2}
                    onChange={(e) => setNps80ccd2(parseFloat(e.target.value) || 0)}
                    className="text-input mono-num"
                  />
                </div>

                <div className="field-group">
                  <span className="field-label">Surcharge Mode (&gt; 50L)</span>
                  <div className="radio-group">
                    <label className="radio-option">
                      <input
                        type="radio"
                        name="surcharge"
                        checked={surchargeMode === 'statutory'}
                        onChange={() => setSurchargeMode('statutory')}
                      />
                      <span>Statutory with Marginal Relief</span>
                    </label>
                    <label className="radio-option">
                      <input
                        type="radio"
                        name="surcharge"
                        checked={surchargeMode === 'flat_25'}
                        onChange={() => setSurchargeMode('flat_25')}
                      />
                      <span>Flat 25%</span>
                    </label>
                  </div>
                </div>

                <div className="field-group" style={{ marginBottom: 0 }}>
                  <span className="field-label">Bonus TDS Mode</span>
                  <div className="radio-group">
                    <label className="radio-option">
                      <input
                        type="radio"
                        name="bonusMode"
                        checked={bonusTaxMode === 'upfront'}
                        onChange={() => setBonusTaxMode('upfront')}
                      />
                      <span>Upfront TDS in Bonus Month (Default)</span>
                    </label>
                    <label className="radio-option">
                      <input
                        type="radio"
                        name="bonusMode"
                        checked={bonusTaxMode === 'spread'}
                        onChange={() => setBonusTaxMode('spread')}
                      />
                      <span>Spread over remaining FY months</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT PANEL */}
        <section style={{ minWidth: 0 }}>
          {sim && sim.total_annual_tds === 0 && (
            <div className="zero-tax-banner">
              <span>
                <b>ZERO ANNUAL INCOME TAX</b> — 100% Section 87A Rebate on taxable income up to ₹12 Lakhs (Gross up to
                ₹12.75L).
              </span>
              <span className="mono-num" style={{ fontWeight: 700 }}>
                TDS: ₹0
              </span>
            </div>
          )}

          {/* KPI Cards */}
          <div className="kpi-grid">
            <div className="bw-kpi-card">
              <div className="bw-kpi-label">Annual Gross</div>
              <div className="bw-kpi-val">{sim ? formatINR(sim.total_annual_gross) : '—'}</div>
            </div>
            <div className="bw-kpi-card">
              <div className="bw-kpi-label">Annual Tax (TDS)</div>
              <div className="bw-kpi-val">{sim ? formatINR(sim.total_annual_tds) : '—'}</div>
            </div>
            <div className="bw-kpi-card">
              <div className="bw-kpi-label">Annual Net In-Hand</div>
              <div className="bw-kpi-val">{sim ? formatINR(sim.total_annual_net_in_hand) : '—'}</div>
            </div>
            <div className="bw-kpi-card">
              <div className="bw-kpi-label">Monthly In-Hand (Apr)</div>
              <div className="bw-kpi-val">
                {sim && sim.monthly_payslips[0] ? formatINR(sim.monthly_payslips[0].net_in_hand) : '—'}
              </div>
            </div>
          </div>

          {/* Monthly Payslip Breakdown Table */}
          <div className="table-toolbar">
            <h3 className="table-title">Monthly Payslip Breakdown</h3>
            <div className="table-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  triggerHaptic('click');
                  runSimulation(monthlyInputs);
                }}
              >
                <RefreshCw size={13} /> Recalculate
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCSV} disabled={!sim}>
                <Download size={13} /> CSV
              </button>
            </div>
          </div>

          <div className="table-scroll-wrapper">
            <table className="payslip-table">
              <thead>
                <tr>
                  <th className="pin-col-1">Month</th>
                  <th className="pin-col-2 num">Annual CTC (₹)</th>
                  <th className="pin-col-3 num">Net In-Hand (₹)</th>
                  <th className="num">PF (₹)</th>
                  <th className="num">Bonus (₹)</th>
                  <th className="num">Gross Salary (₹)</th>
                  <th className="num">Prof. Tax (PT)</th>
                  <th className="num">Monthly TDS (₹)</th>
                  <th className="num">Total Deductions</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {monthlyInputs.map((inp, idx) => {
                  const p = sim?.monthly_payslips[idx];
                  const isHighlighted = (field: EditableField) =>
                    dragFill &&
                    dragFill.field === field &&
                    idx >= Math.min(dragFill.startRow, dragFill.endRow) &&
                    idx <= Math.max(dragFill.startRow, dragFill.endRow);

                  return (
                    <tr key={inp.month_index}>
                      <td className="pin-col-1">{inp.month}</td>

                      <td
                        data-fill-row={idx}
                        data-fill-field="annual_ctc"
                        className={`pin-col-2 editable-cell ${isHighlighted('annual_ctc') ? 'drag-highlight' : ''}`}
                        onMouseEnter={() => {
                          if (dragFill && dragFill.field === 'annual_ctc') {
                            setDragFill({ ...dragFill, endRow: idx });
                          }
                        }}
                      >
                        <input
                          type="number"
                          step={50000}
                          value={inp.annual_ctc}
                          onChange={(e) => updateCell(idx, 'annual_ctc', parseFloat(e.target.value) || 0)}
                          className="cell-input"
                        />
                        <div
                          className="fill-handle"
                          title="Drag down to fill CTC"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setDragFill({
                              field: 'annual_ctc',
                              startRow: idx,
                              endRow: idx,
                              value: inp.annual_ctc,
                            });
                          }}
                          onTouchStart={(e) => {
                            e.stopPropagation();
                            triggerHaptic('tick');
                            setDragFill({
                              field: 'annual_ctc',
                              startRow: idx,
                              endRow: idx,
                              value: inp.annual_ctc,
                            });
                          }}
                        />
                      </td>

                      <td className="pin-col-3 num">{p ? formatINR(p.net_in_hand) : '—'}</td>

                      <td
                        data-fill-row={idx}
                        data-fill-field="pf_contribution"
                        className={`editable-cell ${isHighlighted('pf_contribution') ? 'drag-highlight' : ''}`}
                        onMouseEnter={() => {
                          if (dragFill && dragFill.field === 'pf_contribution') {
                            setDragFill({ ...dragFill, endRow: idx });
                          }
                        }}
                      >
                        <input
                          type="number"
                          step={100}
                          value={inp.pf_contribution}
                          onChange={(e) => updateCell(idx, 'pf_contribution', parseFloat(e.target.value) || 0)}
                          className="cell-input"
                        />
                        <div
                          className="fill-handle"
                          title="Drag down to fill PF"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setDragFill({
                              field: 'pf_contribution',
                              startRow: idx,
                              endRow: idx,
                              value: inp.pf_contribution,
                            });
                          }}
                          onTouchStart={(e) => {
                            e.stopPropagation();
                            triggerHaptic('tick');
                            setDragFill({
                              field: 'pf_contribution',
                              startRow: idx,
                              endRow: idx,
                              value: inp.pf_contribution,
                            });
                          }}
                        />
                      </td>

                      <td
                        data-fill-row={idx}
                        data-fill-field="bonus"
                        className={`editable-cell ${isHighlighted('bonus') ? 'drag-highlight' : ''}`}
                        onMouseEnter={() => {
                          if (dragFill && dragFill.field === 'bonus') {
                            setDragFill({ ...dragFill, endRow: idx });
                          }
                        }}
                      >
                        <input
                          type="number"
                          step={10000}
                          value={inp.bonus}
                          onChange={(e) => updateCell(idx, 'bonus', parseFloat(e.target.value) || 0)}
                          className="cell-input"
                        />
                        <div
                          className="fill-handle"
                          title="Drag down to fill Bonus"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setDragFill({
                              field: 'bonus',
                              startRow: idx,
                              endRow: idx,
                              value: inp.bonus,
                            });
                          }}
                          onTouchStart={(e) => {
                            e.stopPropagation();
                            triggerHaptic('tick');
                            setDragFill({
                              field: 'bonus',
                              startRow: idx,
                              endRow: idx,
                              value: inp.bonus,
                            });
                          }}
                        />
                      </td>

                      <td className="num">{p ? formatINR(p.gross_salary) : '—'}</td>
                      <td className="num">{p ? formatINR(p.professional_tax) : '—'}</td>
                      <td className="num">{p ? formatINR(p.monthly_tds) : '—'}</td>
                      <td className="num">{p ? formatINR(p.total_deductions) : '—'}</td>

                      <td className="editable-cell">
                        <input
                          type="text"
                          value={inp.notes}
                          placeholder="—"
                          onChange={(e) => updateCell(idx, 'notes', e.target.value)}
                          className="cell-input text-left"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* LOWER SECTION: TABS FOR DEEP-DIVE */}
      <section className="tabs-section">
        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'chart' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              setActiveTab('chart');
            }}
          >
            TRAJECTORY CHART
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'inspector' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              setActiveTab('inspector');
            }}
          >
            MONTHLY PAYSLIP INSPECTOR
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'comparison' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('tick');
              setActiveTab('comparison');
            }}
          >
            SECTION 192 VS NAIVE /12 COMPARISON
          </button>
        </div>

        {activeTab === 'chart' && sim && (
          <div>
            <h3 className="table-title" style={{ marginBottom: 10 }}>
              Minimal Cashflow Trajectory (Monthly)
            </h3>
            <TrajectoryChart payslips={sim.monthly_payslips} />
          </div>
        )}

        {activeTab === 'inspector' && sim && selectedPayslip && (
          <div>
            <div style={{ maxWidth: 240, marginBottom: 14 }}>
              <label className="field-label" htmlFor="inspect-month-select">
                Select Month to Inspect
              </label>
              <select
                id="inspect-month-select"
                className="select-input"
                value={inspectMonthIdx}
                onChange={(e) => {
                  triggerHaptic('tick');
                  setInspectMonthIdx(parseInt(e.target.value, 10));
                }}
              >
                {SHORT_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="inspector-grid">
              <div className="inspector-card">
                <h3 className="section-heading" style={{ marginBottom: 4 }}>
                  PAYSLIP: {SHORT_MONTHS[selectedPayslip.month_index - 1].toUpperCase()}
                </h3>
                <div className="field-help" style={{ marginBottom: 12 }}>
                  Active CTC: {formatINR(selectedPayslip.annual_ctc_active)} (
                  {(selectedPayslip.annual_ctc_active / 100_000).toFixed(2)} LPA) • Status:{' '}
                  {selectedPayslip.bonus > 0 ? 'Bonus Disbursed' : 'Regular'}
                </div>

                <div className="inspector-cols">
                  <div>
                    <div className="builder-title" style={{ marginBottom: 6 }}>
                      EARNINGS
                    </div>
                    <div className="line-item">
                      <span>Basic Pay</span>
                      <span className="mono-num">{formatINR(selectedPayslip.basic, 2)}</span>
                    </div>
                    <div className="line-item">
                      <span>HRA</span>
                      <span className="mono-num">{formatINR(selectedPayslip.hra, 2)}</span>
                    </div>
                    <div className="line-item">
                      <span>Special Allowance</span>
                      <span className="mono-num">{formatINR(selectedPayslip.special_allowance, 2)}</span>
                    </div>
                    {selectedPayslip.bonus > 0 && (
                      <div className="line-item">
                        <span>Bonus / Variable</span>
                        <span className="mono-num">{formatINR(selectedPayslip.bonus, 2)}</span>
                      </div>
                    )}
                    <div className="line-item total">
                      <span>Gross Salary</span>
                      <span className="mono-num">{formatINR(selectedPayslip.gross_salary, 2)}</span>
                    </div>
                  </div>

                  <div>
                    <div className="builder-title" style={{ marginBottom: 6 }}>
                      DEDUCTIONS
                    </div>
                    <div className="line-item">
                      <span>Employee PF</span>
                      <span className="mono-num">{formatINR(selectedPayslip.employee_pf, 2)}</span>
                    </div>
                    <div className="line-item">
                      <span>Professional Tax</span>
                      <span className="mono-num">{formatINR(selectedPayslip.professional_tax, 2)}</span>
                    </div>
                    <div className="line-item">
                      <span>Monthly TDS</span>
                      <span className="mono-num">{formatINR(selectedPayslip.monthly_tds, 2)}</span>
                    </div>
                    <div className="line-item total">
                      <span>Total Deductions</span>
                      <span className="mono-num">{formatINR(selectedPayslip.total_deductions, 2)}</span>
                    </div>
                  </div>
                </div>

                <hr className="panel-divider" />
                <div className="bw-kpi-label">NET TAKE-HOME</div>
                <div className="bw-kpi-val" style={{ fontSize: '1.6rem' }}>
                  {formatINR(selectedPayslip.net_in_hand, 2)}
                </div>
              </div>

              <div className="inspector-card">
                <h3 className="section-heading">TDS STATUS</h3>
                <div className="line-item">
                  <span>Months Remaining in FY</span>
                  <strong className="mono-num">{selectedPayslip.months_remaining}</strong>
                </div>
                <div className="line-item">
                  <span>Projected Annual Gross</span>
                  <strong className="mono-num">{formatINR(selectedPayslip.projected_annual_gross)}</strong>
                </div>
                <div className="line-item">
                  <span>Projected Annual Tax</span>
                  <strong className="mono-num">{formatINR(selectedPayslip.projected_annual_tax)}</strong>
                </div>
                <div className="line-item">
                  <span>Cumulative TDS Paid Prior</span>
                  <strong className="mono-num">
                    {formatINR(selectedPayslip.cumulative_tds_paid - selectedPayslip.monthly_tds)}
                  </strong>
                </div>
                <div className="line-item total">
                  <span>Calculated Month TDS</span>
                  <strong className="mono-num">{formatINR(selectedPayslip.monthly_tds)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'comparison' && (
          <div>
            <h3 className="table-title" style={{ marginBottom: 10 }}>
              Dynamic Section 192 vs. Naive Flat (/12) Calculators
            </h3>
            <div className="table-scroll-wrapper">
              <table className="payslip-table" style={{ minWidth: 680 }}>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="num">Actual Sec 192 TDS (₹)</th>
                    <th className="num">Naive Flat TDS (₹)</th>
                    <th className="num">Variance / Gap (₹)</th>
                    <th className="num">Actual In-Hand (₹)</th>
                    <th className="num">Naive In-Hand (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {naiveRows.map((r) => (
                    <tr key={r.month}>
                      <td style={{ fontWeight: 600 }}>{r.month}</td>
                      <td className="num">{formatINR(r.actual_tds)}</td>
                      <td className="num">{formatINR(r.naive_tds)}</td>
                      <td className="num">{formatINR(r.difference)}</td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {formatINR(r.actual_net)}
                      </td>
                      <td className="num">{formatINR(r.naive_net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Zero Tax Modal */}
      {showZeroTaxModal && sim && (
        <div className="modal-backdrop" onClick={() => setZeroTaxModalDismissed(true)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, fontSize: '1.15rem' }}>ZERO INCOME TAX PAYABLE</h3>
            <p style={{ fontSize: '0.86rem', lineHeight: 1.5, color: 'var(--text-subtle)' }}>
              Under the <b>New Tax Regime (Section 115BAC / Budget 2024)</b>, taxable income up to <b>₹12,00,000</b>{' '}
              receives a <b>100% Tax Rebate under Section 87A</b>.
            </p>
            <div
              className="mono-num"
              style={{
                background: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-subtle)',
                padding: '12px 14px',
                borderRadius: 6,
                margin: '12px 0',
                fontSize: '0.84rem',
                lineHeight: 1.6,
              }}
            >
              <div>
                • Annual Gross Salary: <b>{formatINR(sim.total_annual_gross)}</b>
              </div>
              <div>
                • Standard Deduction: <b>{formatINR(standardDeduction)}</b>
              </div>
              <div>
                • Net Taxable Income: <b>{formatINR(sim.final_tax_result.taxable_income)}</b> (≤ ₹12,00,000)
              </div>
              <div style={{ fontWeight: 700, marginTop: 6 }}>• Total Annual TDS: ₹0.00</div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                triggerHaptic('click');
                setZeroTaxModalDismissed(true);
              }}
            >
              Proceed to View My Payslip Schedule →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
