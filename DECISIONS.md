# Architecture Decisions — NutriCare AI

- Adapted backend runtime from Python/FastAPI to **Express + TypeScript + SQLite (`node:sqlite`)** running on port **3000** to match the AI Studio single-container Node 22 environment while delivering full relational persistence, auth, migrations, and REST `/api/*` endpoints.
- Replaced Python XGBoost/LSTM/SHAP runtime with deterministic TypeScript equivalents + server-side **Gemini (`gemini-helium`)** multimodal extraction for Food Scanner & Report OCR, clearly labelled in UI and `ml/model_evaluation/model_cards.md`.
- Implemented **Daily Intake Nutrient Bar Graph** replacing the removed Food Knowledge Graph across dashboard and expanded modal views.
- Used `crypto.scryptSync` + `timingSafeEqual` for password hashing and revocable server-side session tokens (Bearer in memory + HttpOnly SameSite cookie) with strict `account_id` ownership checks on every route.
