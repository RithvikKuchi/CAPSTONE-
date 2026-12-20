import { CoachPanel } from '../components/CoachPanel';

export function CoachPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Nutrition AI Coach</h1>
        <p className="text-xs mt-1" style={{ color: 'var(--nc-muted)' }}>
          Retrieval-first nutrition coaching grounded in your active account profile, daily food logs, verified lab values, and sourced food catalog.
        </p>
      </div>
      <CoachPanel fullPage />
    </div>
  );
}
