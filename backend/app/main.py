from dataclasses import asdict
import os
import sys
from pathlib import Path
from typing import List, Optional, Literal

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

# Ensure project root (containing `core/`) is importable both locally and on GCP
PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from core.payroll_simulator import PayrollSimulator, MonthlyInput  # noqa: E402
from core.tax_engine import DEFAULT_STANDARD_DEDUCTION  # noqa: E402

SHORT_MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"]

app = FastAPI(title="Indian Salary & TDS Simulator API", version="1.0.0")


@app.middleware("http")
async def verify_proxy_secret(request: Request, call_next):
    if request.method == "OPTIONS":
        return await call_next(request)

    client_ip = request.client.host if request.client else ""
    if client_ip in ["127.0.0.1", "::1", "localhost"]:
        return await call_next(request)

    secret = os.getenv("NETLIFY_PROXY_SECRET", "")
    if secret:
        header_secret = request.headers.get("x-netlify-secret", "")
        if header_secret != secret:
            return JSONResponse(
                status_code=403,
                content={"detail": "Forbidden: Requests must originate from the Netlify application."},
            )

    return await call_next(request)


allowed_origins_env = os.getenv(
    "ALLOWED_ORIGINS",
    "https://salarycalculatorbydrishtant.netlify.app,https://utilitiesbydrishtant.netlify.app,capacitor://utilitiesbydrishtant.netlify.app,http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://127.0.0.1:3000",
)
allowed_origins = [o.strip() for o in allowed_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


class HikeItem(BaseModel):
    month: int = Field(ge=1, le=12)
    mode: Literal["pct", "absolute"] = "pct"
    value: float = 0.0


class BonusItem(BaseModel):
    month: int = Field(ge=1, le=12)
    mode: Literal["absolute", "pct"] = "absolute"
    value: float = 0.0


class GenerateInputsRequest(BaseModel):
    base_ctc: float = Field(gt=0, description="Annual Base CTC in INR")
    pf_mode: Literal["min_3000_or_12", "1800", "3000", "12_pct", "custom"] = "min_3000_or_12"
    custom_pf: float = 3000.0
    hikes: List[HikeItem] = []
    bonuses: List[BonusItem] = []


class MonthlyInputRow(BaseModel):
    month_index: int = Field(ge=1, le=12)
    month: str
    annual_ctc: float
    pf_contribution: float
    bonus: float
    prof_tax: float
    notes: str = ""


class SimulateRequest(BaseModel):
    monthly_inputs: List[MonthlyInputRow]
    standard_deduction: float = DEFAULT_STANDARD_DEDUCTION
    nps_80ccd2_annual: float = 0.0
    bonus_tax_mode: Literal["upfront", "spread"] = "upfront"
    surcharge_mode: Literal["statutory", "flat_25"] = "statutory"


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "salary-calculator"}


@app.post("/api/generate-inputs")
def generate_monthly_inputs(req: GenerateInputsRequest):
    hikes_sorted = sorted(req.hikes, key=lambda x: x.month)
    current_ctc = float(req.base_ctc)
    rows = []

    for m in range(1, 13):
        notes = []

        for h in hikes_sorted:
            if h.month == m:
                if h.mode == "pct":
                    current_ctc = round(current_ctc * (1.0 + h.value / 100.0), 2)
                    notes.append(f"Hike (+{h.value:.1f}%)")
                else:
                    current_ctc = float(h.value)
                    notes.append(f"CTC ₹{h.value / 100000:.2f}L")

        b_sum = 0.0
        for b in req.bonuses:
            if b.month == m:
                if b.mode == "absolute":
                    b_amt = float(b.value)
                else:
                    b_amt = round(current_ctc * (b.value / 100.0), 2)
                b_sum += b_amt
                notes.append(f"Bonus ₹{b_amt:,.0f}")

        m_basic = (current_ctc * 0.50) / 12.0
        if req.pf_mode == "1800":
            pf_val = 1800.0
        elif req.pf_mode == "3000":
            pf_val = 3000.0
        elif req.pf_mode == "12_pct":
            pf_val = round(m_basic * 0.12, 2)
        elif req.pf_mode == "custom":
            pf_val = float(req.custom_pf)
        else:
            pf_val = min(3000.0, round(m_basic * 0.12, 2))

        pt_val = 300.0 if m == 11 else 200.0
        if m == 11 and not notes:
            notes.append("Feb PT ₹300")

        rows.append(
            {
                "month_index": m,
                "month": SHORT_MONTHS[m - 1],
                "annual_ctc": float(current_ctc),
                "pf_contribution": float(pf_val),
                "bonus": float(b_sum),
                "prof_tax": float(pt_val),
                "notes": " | ".join(notes),
            }
        )

    return {"rows": rows}


@app.post("/api/simulate")
def simulate_payroll(req: SimulateRequest):
    inputs = [
        MonthlyInput(
            month_index=row.month_index,
            month_name=row.month,
            annual_ctc=float(row.annual_ctc),
            employer_pf=float(row.pf_contribution),
            employee_pf=float(row.pf_contribution),
            bonus=float(row.bonus),
            professional_tax=float(row.prof_tax),
            note=row.notes or "",
        )
        for row in req.monthly_inputs
    ]

    simulator = PayrollSimulator(
        monthly_inputs=inputs,
        standard_deduction=float(req.standard_deduction),
        nps_80ccd2_annual=float(req.nps_80ccd2_annual),
        bonus_tax_mode=req.bonus_tax_mode,
        surcharge_mode=req.surcharge_mode,
    )
    sim_result = simulator.simulate()
    sim_dict = asdict(sim_result)

    total_tax = sim_result.total_annual_tds
    naive_monthly_tds = round(total_tax / 12, 2)
    naive_comparison = []
    for p in sim_result.monthly_payslips:
        diff = round(p.monthly_tds - naive_monthly_tds, 2)
        naive_comparison.append(
            {
                "month": p.month_name,
                "actual_tds": p.monthly_tds,
                "naive_tds": naive_monthly_tds,
                "difference": diff,
                "actual_net": p.net_in_hand,
                "naive_net": round(p.gross_salary - p.employee_pf - p.professional_tax - naive_monthly_tds, 2),
            }
        )

    return {
        "simulation": sim_dict,
        "naive_comparison": naive_comparison,
    }
