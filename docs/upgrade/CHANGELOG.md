# NutriCareAI Upgrade Changelog

## Master Prompt Upgrade Pass (#1–#21)

- **Removed**:
  - Deleted `ios-ar/ARMeasureView.swift` and removed WebXR/ARKit/`ios-ar` note text from `POST /api/measurements` (kept `measurement_records` table for reversible history).
  - Removed `"Why this meal?"` button and modal from `PlannerPage.tsx`.
  - Removed `"Switch to {account}"` button from Pregnancy, Infant, and Senior Care headers (`CareModulesPage.tsx`).
  - Removed `"High-Protein"` and `"Vegetarian Focus"` from fitness goal dropdowns (`ProfilePage.tsx`, `PlannerPage.tsx`, `POST /api/meals/generate`) while preserving `dietaryPreference`.
  - Removed `"Verified Lab Value Trends"` line chart from `ReportsPage.tsx`.
  - Removed Search tab & food catalog grid from `ScannerPage.tsx` (kept `/api/food/search` API endpoint intact).
- **Added / Updated**:
  - **Unique ID (#16)**: CSPRNG 4-character `[a-zA-Z1-9]` (no zero, case-sensitive) `users.unique_id` column + unique index + backfill; login and forgot/reset password accept **Unique ID or Email**; monospace ID with copy button in Profile menu & `ProfilePage`.
  - **Profile Picture (#17)**: `users.avatar_path` column + `POST /api/profile/avatar` (multer ≤5 MB, JPEG/PNG/WebP magic-byte check), `GET /api/profile/avatar/:userId` (auth-gated), `DELETE /api/profile/avatar`; upload/replace/remove UI in `ProfilePage` with initials fallback in `AppShell`.
  - **View-Only Linked Accounts (#21)**: `linked_accounts` table + `POST /api/accounts/link` (rate-limited, verifies owner Unique ID + password, never stores password, notifies owner), `GET /api/accounts/linked`, `DELETE /api/accounts/linked/:id`; server-side `403 READ_ONLY_LINK` enforcement on mutations and `403 READ_ONLY_REPORTS_RESTRICTED` on raw `/api/reports*`; `"Link existing (view-only)"` tab inside Add Care Account modal; `"View only"` badge/banner; unlink/revoke panel in `ProfilePage`.
  - **Scanner (#18–#20)**: Opens directly on **Scan** tab, auto-starts camera with graceful fallback to **Upload**; stops camera tracks on unmount/tab switch; `POST /api/food/scan` flags junk food with `isJunk` & `junkInfo`; unselected Yes/No `"Did you eat this?"` prompt logs via `/api/junk-food/log` only when user chooses Yes.
  - **Coach (#10, #14)**: Junk analysis chart highlights **Sugar (g)** & **Bad kcal** + `"Show as table"` toggle with accessible alt text; Web Speech API **Pause / Resume** control releases microphone when paused and appends transcript on resume.
  - **Reports & Dashboard (#11, #12)**: Colour-blind safe text/icon status badges alongside bar colours; `"No reference range"` handling for null ranges; `"See my timetable"` link & educational disclaimer on Dashboard `Recommended Diet` card.
  - **Languages (#3, #15)**: Expanded language registry to English + all 22 scheduled Indian languages (`ur`, `ks`, `sd` RTL; unreviewed bundles fall back safely to English).
