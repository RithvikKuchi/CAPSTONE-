# NutriCare AI — Phase 0 Audit & Implementation Tracker

Generated: 2026-12-20

## Stack Detected
- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Recharts + Lucide Icons + react-i18next
- **Backend**: Express 4 + TypeScript (`tsx server.ts`) + Node.js built-in SQLite (`node:sqlite` `DatabaseSync`)
- **Auth**: Scrypt password hashes + SHA-256 hashed session tokens in SQLite (`sessions`), HttpOnly `SameSite=None; Secure; Partitioned` cookie + Bearer header support
- **AI / Integrations**: `@google/genai` (server-side only via `GEMINI_API_KEY`), `nodemailer` SMTP (`server/mailer.ts`), optional SMS webhook
- **Test / Build**: `npm test` (`tsx --test`), `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`)

## Status of Requirements (#1–#21)

| # | Requirement | Status before this pass | Files Involved |
|---|---|---|---|
| 1 | Top-right Profile section | Partial (needs Unique ID + copy + uploaded avatar) | `src/components/AppShell.tsx` |
| 2 | Notifications pop-up | Done (extend events for viewer link/unlink, vaccines, reports) | `src/components/AppShell.tsx`, `server/routesCore.ts`, `server/routesModules.ts` |
| 3 | Multilingual language support | Partial (20 langs; expand registry to English + 22 scheduled Indian languages) | `src/i18n/index.ts`, `src/types/index.ts` |
| 4 | Move Health Profile into User Profile | Done | `src/pages/ProfilePage.tsx`, `src/pages/DashboardPage.tsx` |
| 5 | Preserve signup category & exclude in Add Care Account | Done | `src/components/AppShell.tsx`, `server/routesCore.ts` |
| 6 | Forgot password (email + mobile alert, accept ID or Email) | Partial (needs Unique ID lookup + neutral message) | `server/routesCore.ts`, `src/pages/LoginPage.tsx` |
| 7 | Remove SHAP modal & UI text | Partial (`PlannerPage.tsx` still has "Why this meal?" modal) | `src/pages/PlannerPage.tsx` |
| 8 | Infant health profile (vaccine, milk, weight, length, sleep) | Done (ensure viewer-only read-only state) | `src/pages/CareModulesPage.tsx`, `server/routesModules.ts` |
| 9 | Remove AR Measure completely | Partial (`ios-ar/ARMeasureView.swift` + AR strings in `/measurements`) | `ios-ar/ARMeasureView.swift`, `server/routesModules.ts` |
| 10 | Junk Food Analyzer inside AI Coach w/ bar graph | Partial (add Sugar & Bad calories focus + Show as table toggle) | `src/components/CoachPanel.tsx`, `server/routesModules.ts` |
| 11 | Health report colour-coded bar chart & Dashboard diet card | Partial (remove old line chart, add icons/text + No reference range + timetable link) | `src/pages/ReportsPage.tsx`, `src/pages/DashboardPage.tsx` |
| 12 | NBH dining menu Sunday–Saturday timetable | Done (ensure `Plan updated` toast on diet/activity change) | `data/nbh_dining_menu.json`, `server/diningMenu.ts`, `src/pages/PlannerPage.tsx` |
| 13 | Remove "High protein" & "Vegetarian focus" goal options | Missing | `src/pages/ProfilePage.tsx`, `src/pages/PlannerPage.tsx`, `server/routesCore.ts` |
| 14 | Pause / Resume while listening | Missing | `src/components/CoachPanel.tsx` |
| 15 | All 22 scheduled Indian languages + honest voice matrix | Partial | `src/i18n/index.ts`, `docs/upgrade/i18n-voice-matrix.md` |
| 16 | 4-char Unique ID (`^[a-zA-Z1-9]{4}$`) + sign-in by ID or Email | Missing | `server/db.ts`, `server/auth.ts`, `server/routesCore.ts`, `src/pages/LoginPage.tsx`, `src/components/AppShell.tsx` |
| 17 | Profile picture upload/replace/remove in My Account | Missing | `server/db.ts`, `server/routesCore.ts`, `src/pages/ProfilePage.tsx`, `src/components/AppShell.tsx` |
| 18 | Scanner defaults to Scan, auto-starts camera, remove Search tab | Missing | `src/pages/ScannerPage.tsx` |
| 19 | Junk-food notice from Coach on scan/upload | Missing | `server/routesModules.ts`, `src/pages/ScannerPage.tsx` |
| 20 | Coach asks "Did you eat this?" before logging junk scan | Missing | `src/pages/ScannerPage.tsx`, `src/components/CoachPanel.tsx`, `server/routesModules.ts` |
| 21 | View-only Linked Account (Aarav scenario) + remove care-page switcher | Missing | `server/db.ts`, `server/auth.ts`, `server/routesCore.ts`, `src/components/AppShell.tsx`, `src/pages/CareModulesPage.tsx`, `src/pages/SettingsPage.tsx` |
| Extra | Remove "Verified Lab Value Trends" line chart | Missing | `src/pages/ReportsPage.tsx` |

## Decisions Applied (D1–D13)
- **D1**: Entire "Why this meal?" SHAP modal removed from `PlannerPage.tsx`; backend ranking engine untouched.
- **D2**: Unique ID field marked required with red `*`; literal `*` disallowed inside the ID string.
- **D3**: Single `dietary_preference` field preserved; only `high_protein` and `vegetarian` goal options removed from `fitness_goal`.
- **D4**: Password reset security alert sent via in-app notification + optional SMS/push hook; reset token/link sent via email only.
- **D5**: Junk-food confirmation ("Did you eat this?") shown once per junk-flagged scan, unselected Yes/No buttons, never auto-logged.
- **D6**: View-only linked account sees dashboard & care page read-only; raw lab reports & settings blocked server-side (`403 READ_ONLY_LINK`).
- **D7**: NBH dining menu xlsx/PDF transcribed as rotating 14-day cycle aligned strictly Sunday–Saturday.
- **D8**: Dining menu excluded for Infant accounts.
- **D9**: Unique ID regex `^[a-zA-Z1-9]{4}$` (no zero), case-sensitive, CSPRNG generated, immutable, unique-indexed.
- **D10**: Search mode removed from `ScannerPage.tsx`; `/api/food/search` endpoint preserved for other modules.
- **D11**: Scan headers referencing Pictures/Menu treated as attached screenshots & dining menu PDF.
- **D12**: Existing account deletion path in Settings left unchanged (struck-out item cancelled).
- **D13**: Add Care Account excludes categories already owned by the user.
