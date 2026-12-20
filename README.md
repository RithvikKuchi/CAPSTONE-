# NutriCare AI

AI-Driven Personalized Nutrition Monitoring and Recommendation System for Healthcare.

## Quick Start
1. Install dependencies: `npm install`
2. Run unit tests: `npm test`
3. Build & start server (port 3000): `npm run dev`

## Demo Account Login
- **Email:** `demo@nutricare.ai`
- **Password:** `Demo@1234`
- Includes 4 isolated accounts ready to switch from the top-right avatar menu:
  - **General:** Aarav Sharma (prediabetes-aware, peanut allergy, 10 days logged, verified demo labs)
  - **Pregnancy Care:** Meera Sharma (Trimester 2, Week 21)
  - **Infant Care:** Rohan Sharma (7 months, feeding logs + WHO growth chart)
  - **Senior Care (60+):** Ramesh Sharma (68 yrs, hypertension/vitamin D focus)

## What Is Real vs Demo/Fallback
- **Real:** SQLite relational persistence (`data/nutricare.db`), salted `scrypt` password hashing, revocable sessions, strict multi-account isolation, hard allergen filter (`0` violations unit-tested), Mifflin–St Jeor/BMI/trimester/infant calculations, Recharts visualizations, Light/Dark themes, i18next + Urdu RTL, Web Speech API voice search/TTS, JSON export, account deletion, and server-side Gemini multimodal/coach calls when `GEMINI_API_KEY` is configured.
- **Demo/Fallback:** Seeded nutrition values (`DEMO_IFCT_SEED`, `DEMO_PREDEFINED_SEED`), damped trend forecaster (LSTM-ready fallback), additive suitability ranker & SHAP breakdown (XGBoost/SHAP surrogate), simulated Email/SMS adapters, and optional `ios-ar/ARMeasureView.swift` for native LiDAR.

*Educational guidance only — not medical advice or diagnosis.*
