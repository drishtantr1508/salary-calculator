import React, { useState } from 'react';
import type { MonthlyPayslip } from '../types';

const SHORT_MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

interface TrajectoryChartProps {
  payslips: MonthlyPayslip[];
}

function formatCompactINR(val: number): string {
  if (val >= 100000) {
    return `₹${(val / 100000).toFixed(1)}L`;
  }
  if (val >= 1000) {
    return `₹${Math.round(val / 1000)}k`;
  }
  return `₹${Math.round(val)}`;
}

function formatFullINR(val: number): string {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

export const TrajectoryChart: React.FC<TrajectoryChartProps> = ({ payslips }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!payslips || payslips.length === 0) return null;

  const width = 800;
  const height = 320;
  const pad = { top: 24, right: 24, bottom: 38, left: 62 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allVals = payslips.flatMap((p) => [p.gross_salary, p.net_in_hand, p.monthly_tds]);
  const maxY = Math.max(1000, ...allVals) * 1.1;

  const xFor = (i: number) => pad.left + (i / Math.max(1, payslips.length - 1)) * plotW;
  const yFor = (v: number) => pad.top + plotH - (v / maxY) * plotH;

  const buildPath = (getter: (p: MonthlyPayslip) => number) =>
    payslips
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(getter(p)).toFixed(1)}`)
      .join(' ');

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxY * t);
  const activePoint = hoverIdx !== null ? payslips[hoverIdx] : null;

  return (
    <div className="chart-container">
      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-line solid-blue" />
          Net In-Hand
        </span>
        <span className="legend-item">
          <span className="legend-line dashed-green" />
          Gross Salary
        </span>
        <span className="legend-item">
          <span className="legend-line dotted-amber" />
          Monthly TDS
        </span>
      </div>

      <div className="chart-svg-wrap">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="trajectory-svg"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal grid lines */}
          {gridTicks.map((tick, idx) => {
            const y = yFor(tick);
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                  opacity={0.65}
                  className="mono-num"
                >
                  {formatCompactINR(tick)}
                </text>
              </g>
            );
          })}

          {/* Vertical grid lines & X labels */}
          {payslips.map((p, i) => {
            const x = xFor(i);
            return (
              <g key={p.month_index}>
                <line
                  x1={x}
                  y1={pad.top}
                  x2={x}
                  y2={height - pad.bottom}
                  stroke="currentColor"
                  strokeOpacity={hoverIdx === i ? 0.25 : 0.08}
                  strokeWidth={hoverIdx === i ? 1.5 : 1}
                />
                <text
                  x={x}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={hoverIdx === i ? 700 : 500}
                  fill="currentColor"
                  opacity={hoverIdx === i ? 1 : 0.65}
                >
                  {SHORT_MONTHS[p.month_index - 1]}
                </text>
              </g>
            );
          })}

          {/* Gross Salary (Emerald Dashed) */}
          <path
            d={buildPath((p) => p.gross_salary)}
            fill="none"
            stroke="#059669"
            strokeWidth={1.8}
            strokeDasharray="6 4"
          />

          {/* Monthly TDS (Amber Dotted) */}
          <path
            d={buildPath((p) => p.monthly_tds)}
            fill="none"
            stroke="#d97706"
            strokeWidth={2}
            strokeDasharray="2 4"
          />

          {/* Net In-Hand (Royal Blue Solid) */}
          <path
            d={buildPath((p) => p.net_in_hand)}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2.7}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Data markers */}
          {payslips.map((p, i) => {
            const cx = xFor(i);
            return (
              <g key={`pts-${p.month_index}`}>
                <circle
                  cx={cx}
                  cy={yFor(p.net_in_hand)}
                  r={hoverIdx === i ? 5.5 : 3.5}
                  fill="#2563eb"
                />
                {hoverIdx === i && (
                  <>
                    <circle cx={cx} cy={yFor(p.gross_salary)} r={4} fill="#059669" />
                    <circle cx={cx} cy={yFor(p.monthly_tds)} r={4} fill="#d97706" />
                  </>
                )}
                {/* Invisible hit target column */}
                <rect
                  x={cx - plotW / 24}
                  y={pad.top}
                  width={plotW / 12}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                  onClick={() => setHoverIdx(hoverIdx === i ? null : i)}
                />
              </g>
            );
          })}
        </svg>

        {activePoint && (
          <div className="chart-tooltip">
            <div className="chart-tooltip-title">
              {SHORT_MONTHS[activePoint.month_index - 1]} • Active CTC {formatCompactINR(activePoint.annual_ctc_active)}
            </div>
            <div className="chart-tooltip-row">
              <span className="dot blue" /> Net In-Hand: <strong className="mono-num">{formatFullINR(activePoint.net_in_hand)}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span className="dot green" /> Gross Salary: <strong className="mono-num">{formatFullINR(activePoint.gross_salary)}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span className="dot amber" /> Monthly TDS: <strong className="mono-num">{formatFullINR(activePoint.monthly_tds)}</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
