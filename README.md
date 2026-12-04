<div align="center">

# DESCEND

### Diabetes Educational Screening & Community Evaluation for Non-Diagnostic Risk

**A bilingual (Tagalog / English) Type 2 Diabetes Mellitus (T2DM) hereditary and metabolic risk-awareness web application.**

[![Live Website](https://img.shields.io/badge/Live_Site-descendt2dm.me-1b5e20?style=for-the-badge&logo=netlify&logoColor=white)](https://descendt2dm.me/)
[![Frontend](https://img.shields.io/badge/Frontend-React_19_+_Vite_+_TS-0ea5e9?style=for-the-badge&logo=react&logoColor=white)](Frontend/)
[![Backend](https://img.shields.io/badge/Backend-Flask_3.1_+_scikit--learn-111827?style=for-the-badge&logo=flask&logoColor=white)](Backend/)
[![Database](https://img.shields.io/badge/Database_&_Auth-Supabase-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white)](supabase/migrations/)
[![Model ROC-AUC](https://img.shields.io/badge/ExtraTrees_ROC--AUC-0.9545-2e7d32?style=for-the-badge)](docs/DEFENSE_QUICK_REFERENCE_METRICS_AND_MODEL.md)

[Live Preview](#live-website-snapshot) · [Key Features](#key-features) · [ML Model & Validation](#machine-learning-pipeline--validation) · [Architecture](#architecture--tech-stack) · [Local Setup](#local-development) · [API](#api-overview) · [Documentation](#documentation-index)

</div>

---

> [!IMPORTANT]
> **Educational & Non-Diagnostic Notice:** DESCEND is an academic thesis prototype designed for **health education, risk awareness, and exploratory screening**. It is **not** a clinical diagnostic device and cannot replace laboratory testing (such as Fasting Blood Glucose or HbA1c) or advice from a licensed healthcare professional.

---

## Live Website Snapshot

Visit the deployed web application at **[https://descendt2dm.me/](https://descendt2dm.me/)**.

<div align="center">
  <a href="https://descendt2dm.me/" target="_blank" rel="noopener noreferrer">
    <img src="docs/assets/website-snapshot.png" alt="DESCEND Landing Page Snapshot — Tagalog Default View at descendt2dm.me" width="100%" />
  </a>
  <p><em>Landing page at <a href="https://descendt2dm.me/">descendt2dm.me</a> (default Tagalog view with instant English toggle, educational disclaimer, and guest privacy notice).</em></p>
</div>

<details>
<summary><strong>Preview: Dual-Path Assessment Entry (English View)</strong></summary>
<br />
<div align="center">
  <a href="https://descendt2dm.me/assessment" target="_blank" rel="noopener noreferrer">
    <img src="docs/assets/assessment-snapshot.png" alt="DESCEND Dual-Path Assessment Screen — English View" width="90%" />
  </a>
  <p><em>Guest assessment entry separating diagnosed T2DM lifestyle management from undiagnosed predictive hereditary risk scoring.</em></p>
</div>
</details>

---

## Key Features

- **Bilingual Filipino-First Experience:** Seamless switching between **Tagalog** (default) and **English** across landing, survey, results, management, and account screens, with optional read-aloud support via the browser Web Speech API (and optional Azure Neural Speech for Tagalog).
- **Dual-Path Clinical Triage:** Routes physician-diagnosed T2DM respondents to a dedicated lifestyle **Management** path (`/management`) without invoking predictive scoring, while undiagnosed respondents proceed through hereditary and metabolic risk estimation (`/results`).
- **Multi-Generational Hereditary Risk Modeling:** Captures parent, grandparent, sibling, and aunt/uncle T2DM history alongside age, sex, BMI, hypertension, physical activity, dietary habits, smoking, alcohol, sleep, diagnosis ages, and optional blood markers (fasting glucose / HbA1c).
- **Calibrated Ensemble + Transparent Blending:** Combines a Platt-calibrated `ExtraTreesClassifier` with structural lineage/metabolic blending and bounded soft adjustments to output clear **Low (0–33%)**, **Moderate (34–66%)**, and **High (67–100%)** awareness bands.
- **Privacy-First Guest Mode & User Accounts:** Guests can complete assessments locally within their browser session without creating an account. Registered users (Supabase Email/Password or Google OAuth) can save results, view history on `/dashboard`, and manage profiles on `/account`.
- **Research & Admin Capabilities:** Role-protected Admin Dashboard (`/admin`) featuring aggregate analytics, user/role administration, audit logs, CSV exports, model evaluation metrics, and password-gated QA test-case presets (`TC-01`–`TC-16`).

---

## Machine Learning Pipeline & Validation

Undiagnosed assessments follow a multi-stage transparent scoring pipeline documented in [docs/RISK_SCORING.md](docs/RISK_SCORING.md) and [docs/CALCULATION_README.md](docs/CALCULATION_README.md):

```text
Survey Inputs ─▶ Feature Engineering (14 features) ─▶ Calibrated ExtraTrees (400 trees)
             ─▶ Structural Lineage/Metabolic Blend ─▶ Bounded Soft Adjustments ─▶ Risk Band (Low / Moderate / High)
```

### 5-Fold Stratified Cross-Validation Results

Evaluated using 5-fold stratified cross-validation (`StratifiedKFold`, seed `42`, zero cross-fold participant leakage) on the standardized Filipino survey dataset ($N = 1{,}080$: 400 T2DM positive / 680 negative) with a recall-constrained operational cutoff of $\tau^* = 0.580$:

| Metric | 5-Fold CV Result | Role in Screening Evaluation |
| :--- | :---: | :--- |
| **ROC-AUC** | **0.9545** | Overall threshold-independent discrimination |
| **PR-AUC** | **0.9289** | Minority-class performance under class imbalance |
| **Brier Score** | **0.0949** | Probability calibration quality (< 0.10 = well-calibrated) |
| **Sensitivity (Recall)** | **86.00%** | Minimizes missed at-risk individuals (`TP = 344`, `FN = 56`) |
| **Specificity** | **90.15%** | Minimizes false alarms (`TN = 613`, `FP = 67`) |
| **Precision (PPV)** | **83.70%** | Positive alert reliability |
| **NPV** | **91.63%** | Confidence when classified as non-elevated risk |
| **F1-Score** | **84.84%** | Harmonic balance of precision and recall |
| **Accuracy** | **88.61%** | Overall pooled classification accuracy |

> For full fold-by-fold tables, hyperparameter rationale (`n_estimators=400`, `max_depth=6`, `min_samples_leaf=3`, `class_weight='balanced'`, Platt sigmoid calibration), and TRIPOD/STARD references, see [docs/THESIS_MANUSCRIPT_5FOLD_CV_ANALYSIS.md](docs/THESIS_MANUSCRIPT_5FOLD_CV_ANALYSIS.md) and [docs/DEFENSE_QUICK_REFERENCE_METRICS_AND_MODEL.md](docs/DEFENSE_QUICK_REFERENCE_METRICS_AND_MODEL.md).

---

## Architecture & Tech Stack

```mermaid
flowchart LR
    User["User Browser\n(Tagalog / English)"] --> FE["Frontend (Netlify)\nReact 19 · Vite · TypeScript\ndescendt2dm.me"]
    FE -- "HTTPS REST API\n(/api/estimate, /api/predict, ...)" --> BE["Backend (Vercel)\nFlask 3.1 · ExtraTrees ML\ndescendt2dm.vercel.app"]
    FE -- "Auth & Session\n(Email / Google OAuth)" --> SB["Supabase\nPostgreSQL · RLS · Auth\n(Resend SMTP)"]
    BE -- "JWT Verification & SQLAlchemy" --> SB
```

| Layer | Technology | Hosting / Root | Live Endpoint |
| :--- | :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, React Router 7, Chart.js, Framer Motion | Netlify (`Frontend/`) | [https://descendt2dm.me](https://descendt2dm.me/) |
| **Backend API** | Python ≥ 3.11, Flask 3.1, SQLAlchemy 2, scikit-learn 1.5.2, NetworkX | Vercel (`Backend/`) | [https://descendt2dm.vercel.app/api/health](https://descendt2dm.vercel.app/api/health) |
| **Database & Auth** | Supabase PostgreSQL with Row-Level Security (RLS) + Resend SMTP | Supabase (`supabase/migrations/`) | Managed via Supabase |

---

## Repository Structure

```text
DESCEND/
├── Frontend/                  # React + Vite + TypeScript SPA (Netlify)
│   ├── src/
│   │   ├── api/               # REST API client, payload mappers, audit helpers
│   │   ├── components/        # Reusable bilingual UI & assessment components
│   │   ├── context/           # Auth, Language (TL/EN), and Assessment state
│   │   └── pages/             # Landing, Access, Assessment, Results, Management, Dashboards
│   └── .env.example
├── Backend/                   # Flask ML API & model training (Vercel)
│   ├── descend/
│   │   ├── api/               # Blueprints: health, auth, assessment, profile, admin
│   │   ├── ml/                # Feature builder, ExtraTrees modeling, predictor, soft_adjust
│   │   └── models/            # SQLAlchemy User & Assessment models
│   ├── tests/                 # Pytest suite (API, auth, ML prediction, thresholds, survey map)
│   ├── index.py               # Vercel serverless entrypoint
│   ├── run.py                 # Local development server entrypoint
│   ├── train.py               # Standalone CLI model training entrypoint
│   └── .env.example
├── supabase/
│   └── migrations/            # Ordered SQL migrations (001–010: schema, RLS, roles, audit logs, consent)
├── scripts/
│   └── start-backend.ps1      # Windows PowerShell helper to launch the local Flask server
├── docs/
│   ├── assets/                # Website screenshots embedded in this README
│   └── *.md                   # Clinical rationale, scoring formulas, CV analysis, deployment guides
└── netlify.toml               # Netlify build & SPA redirect configuration (Node 22)
```

---

## Local Development

### Prerequisites

- **Node.js** `>= 22.0.0` (required by `@supabase/supabase-js` and Azure Speech SDK; matches `netlify.toml`)
- **Python** `>= 3.11` (matches `Backend/pyproject.toml`)

### 1. Configure Environment Variables

Copy the example environment files and populate your local values (full setup details are in [docs/DEPLOY.md](docs/DEPLOY.md)):

```bash
cp Frontend/.env.example Frontend/.env.local
cp Backend/.env.example Backend/.env
```

> [!NOTE]
> **Automatic SQLite Fallback (Local Dev):** If `SQLALCHEMY_DATABASE_URI`, `DATABASE_URL`, or MySQL variables point to an unreachable database during local development, the backend automatically fails over to `Backend/instance/t2dm_dev.db`. Set `DATABASE_FAILOVER_TO_SQLITE=false` in `Backend/.env` to fail fast instead. This fallback is disabled on Vercel.

### 2. Run the Backend API

```bash
cd Backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS / Linux:      source .venv/bin/activate
pip install -r requirements.txt

# Optional: install test & training script dependencies (pytest, pandas, openpyxl)
pip install -e ".[dev,scripts]"

python run.py
```

On Windows, you can also run `.\scripts\start-backend.ps1` from the repository root. The API listens on `http://127.0.0.1:5000` by default.

### 3. Run the Frontend App

```bash
cd Frontend
npm install
npm run dev
```

The Vite dev server runs at `http://localhost:5173`.

### Useful Development & Verification Commands

| Task | Directory | Command |
| :--- | :--- | :--- |
| Typecheck, lint, and production build | `Frontend/` | `npm run verify` |
| TypeScript typecheck only | `Frontend/` | `npm run typecheck` |
| ESLint check | `Frontend/` | `npm run lint` |
| Run backend automated tests | `Backend/` | `pytest` |
| Retrain ExtraTrees model artifact | `Backend/` | `python train.py` |

---

## API Overview

All Flask routes are mounted under `/api`:

| Method & Endpoint | Description |
| :--- | :--- |
| `GET /api/health` | Service health check (`{"status": "ok"}`) |
| `POST /api/estimate` & `POST /api/predict` | Runs dual-path triage (management path for diagnosed users; ExtraTrees + soft adjustment for undiagnosed users) |
| `GET / PATCH / DELETE /api/history` | View, update labels, delete, or export (`/api/history/export`) saved assessments |
| `GET / PATCH /api/profile` | Fetch or update authenticated user profile; `GET /api/profile/history` & `POST /api/profile/history/save` |
| `POST /api/auth/*` | Local/legacy auth endpoints (`register`, `login`, `forgot-password`, `reset-password`, `change-password`, `GET /me`) |
| `GET / PATCH / POST /api/admin/*` | Admin overview, CSV export, user role/status management, model evaluation metrics, and artifact upload |

---

## Documentation Index

### Clinical & Scoring Methodology
- [Risk Scoring Pipeline & Soft Adjustments](docs/RISK_SCORING.md)
- [Risk Indicator Calculation Formulas](docs/CALCULATION_README.md)
- [Clinician Factor Percentages (Endocrinology Handout)](docs/CLINICIAN_FACTOR_PERCENTAGES.md)
- [T1D vs. T2D Clinical & System Rationale](docs/T1D_VS_T2D_CLINICAL_RATIONALE.md)
- [Survey Review Step Plan](docs/SURVEY_REVIEW_STEP_PLAN.md)
- [Informed Consent & WHO Google Form Alignment](docs/INFORMED_CONSENT_WHO_GFORM.md)

### Data, Machine Learning & Thesis Defense
- [Thesis Defense Quick-Reference: Metrics & Model Architecture](docs/DEFENSE_QUICK_REFERENCE_METRICS_AND_MODEL.md)
- [5-Fold Cross-Validation & Confusion Matrix Manuscript Reference](docs/THESIS_MANUSCRIPT_5FOLD_CV_ANALYSIS.md)
- [ExtraTrees Defense Q&A: Critiques & Counters](docs/EXTRATREES_DEFENSE_ATTACKS_AND_COUNTERS.md)
- [ML Validation & Documentation Plan](docs/ML_VALIDATION_AND_DOCUMENTATION_PLAN.md)
- [Survey Data Cleaning for Training](docs/DATA_CLEANING.md)
- [Google Form Field Inventory](docs/GOOGLE_FORM_FIELD_INVENTORY.md)

### Deployment & Infrastructure
- [Full Deployment Guide (GitHub → Supabase + Vercel + Netlify)](docs/DEPLOY.md)
- [Custom Domain Setup: `descendt2dm.me` (Namecheap)](docs/CUSTOM_DOMAIN.md)
- [Google Sign-In (Supabase OAuth) Setup & Troubleshooting](docs/GOOGLE_SIGNIN.md)
- [Resend Email Confirmation (Supabase SMTP)](docs/RESEND_EMAIL.md)
