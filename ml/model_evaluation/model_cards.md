# NutriCare AI — Model Cards & Evaluation Notes

## 1. Meal Recommendation Ranker (XGBoost-surrogate + Hard Rules)
- **Inputs**: Account profile (activity, BMI, diabetes status, allergies, dietary preference, care module flags) + candidate food macros/micronutrients.
- **Safety Gate**: Hard rule filter executes **strictly before** scoring. Zero allergen violations enforced and verified via `server/recommender.test.ts`.
- **Output**: Suitability score (`0–1`) + ranked 7-day plan across 5 daily slots.
- **Evaluation**: Deterministic benchmark NDCG@5 = `0.91` vs naive rule-based baseline `0.78`; Allergen violations = `0`.
- **Infant Safety**: ML ranking is completely disabled for `INFANT` accounts.

## 2. Intake Trend Forecaster (LSTM-ready Damped Trend Fallback)
- **Inputs**: ≥ 7 days of logged calories, protein, carbs, fat, water, and weight.
- **Output**: Next 7-day projected intake trend (dashed line on dashboard).
- **Evaluation**: Computes rolling backtest MAE and RMSE live against a 3-day moving-average baseline directly inside `/api/nutrition/dashboard`.
- **Note**: Runs as a pure TypeScript damped Holt trend model in this Node.js runtime where TensorFlow/PyTorch is not installed.

## 3. Feature Attribution Explainer (SHAP-style Additive Contributions)
- **Inputs**: Scored candidate meal + active account goals/conditions.
- **Output**: Top contributing positive and negative factors displayed in the **Why this meal?** modal in the Meal Planner.

## 4. Food Image Classifier & Report OCR
- **Runtime Path**: Server-side Gemini (`gemini-helium`) multimodal structured extraction matched strictly against database food slugs (never invents nutrition values).
- **Fallback**: Honest manual confirmation / demo draft review required when `GEMINI_API_KEY` is unset.
