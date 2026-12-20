import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, CheckCircle2, Send } from 'lucide-react';
import { apiFetch } from '../services/api';
import { useApp } from '../context/AppContext';
import type { CoachMessage, PlannerSlotKey, TodayMealPlanResponse } from '../types';

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface MealPlanCoachSidebarProps {
  plan: TodayMealPlanResponse;
  onLogSlot: (slot: PlannerSlotKey, status: 'taken' | 'skipped', dishes?: string[]) => Promise<void>;
  onOpenSwapModal: (slot?: PlannerSlotKey) => void;
  disabled?: boolean;
}

function buildInitialGuidance(plan: TodayMealPlanResponse): string {
  const snackSlot = plan.meals.find((m) => m.slot === 'snack');
  const nextPending = plan.meals.find((m) => m.status === 'pending' || m.status === 'upcoming');
  const topSnack = snackSlot?.availableItems
    .filter((i) => i.course === 'snack' || i.protein_g >= 4)
    .sort((a, b) => b.protein_g - a.protein_g)[0];

  const progress =
    plan.takenCount === 0
      ? `You haven't logged any meals yet today. Your target is ${plan.targets.kcal.toLocaleString()} kcal with ${Math.round(plan.targets.protein_g)}g protein.`
      : `Great pace — you've logged ${plan.takenCount} of 4 meals (${plan.consumed.kcal.toLocaleString()} / ${plan.targets.kcal.toLocaleString()} kcal, ${plan.remaining.kcal.toLocaleString()} kcal remaining).`;

  const tip =
    snackSlot && snackSlot.status !== 'taken' && topSnack
      ? `For your 4:30 PM Snack, consider **${topSnack.name}** (${topSnack.protein_g}g protein, ${topSnack.kcal} kcal) from today's menu.`
      : nextPending
        ? `Up next: **${nextPending.label}** (${nextPending.time}) — ${nextPending.recommendedCombo}.`
        : `All 4 meals are logged for today. Keep hydrating!`;

  return `${progress}\n\n${tip}`;
}

function renderBoldText(text: string) {
  return text.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={i} className={line.trim() === '' ? 'block h-2' : 'block'}>
        {parts.map((part, j) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={j}>{part.slice(2, -2)}</strong>;
          }
          return part;
        })}
      </span>
    );
  });
}

export function MealPlanCoachSidebar({ plan, onLogSlot, onOpenSwapModal, disabled = false }: MealPlanCoachSidebarProps) {
  const { language } = useApp();
  const initialText = useMemo(() => buildInitialGuidance(plan), [
    plan.date,
    plan.takenCount,
    plan.consumed.kcal,
    plan.targets.kcal,
  ]);
  const [messages, setMessages] = useState<ChatBubble[]>([
    { id: 'intro', role: 'assistant', text: initialText },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'intro') {
        return [{ id: 'intro', role: 'assistant', text: initialText }];
      }
      return prev;
    });
  }, [initialText]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const appendBubble = (role: 'user' | 'assistant', text: string) => {
    setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, role, text }]);
  };

  const handleQuickAction = async (action: 'log_snack' | 'view_options' | 'macro_breakdown') => {
    if (action === 'log_snack') {
      const snack = plan.meals.find((m) => m.slot === 'snack');
      appendBubble('user', 'Log afternoon snack');
      if (!snack) return;
      if (disabled) {
        appendBubble('assistant', 'View-only mode is active. Switch to your own account to log meals.');
        return;
      }
      if (snack.status === 'taken') {
        appendBubble(
          'assistant',
          `Your 4:30 PM Snack (**${snack.activeCombo}**) is already logged at ${snack.macros.kcal} kcal (${snack.macros.protein_g}g protein).`
        );
        return;
      }
      await onLogSlot('snack', 'taken', snack.selectedDishes);
      appendBubble(
        'assistant',
        `Logged **${snack.activeCombo}** for your 4:30 PM Snack (+${snack.recommendedMacros.kcal} kcal, +${snack.recommendedMacros.protein_g}g protein).`
      );
      return;
    }

    if (action === 'view_options') {
      appendBubble('user', "View today's options");
      const lines = plan.meals.map((m) => {
        const names = m.availableItems.slice(0, 6).map((i) => i.name).join(', ');
        const extra = m.availableItems.length > 6 ? ` +${m.availableItems.length - 6} more` : '';
        return `**${m.label} (${m.time}):** ${names}${extra}`;
      });
      appendBubble('assistant', `Here are today's available Daily Menu options:\n\n${lines.join('\n')}`);
      return;
    }

    if (action === 'macro_breakdown') {
      appendBubble('user', 'Check daily macro breakdown');
      const lines = [
        `**Calories:** ${plan.consumed.kcal.toLocaleString()} / ${plan.targets.kcal.toLocaleString()} kcal (${plan.remaining.kcal.toLocaleString()} left)`,
        `**Protein:** ${Math.round(plan.consumed.protein_g)}g / ${Math.round(plan.targets.protein_g)}g (${Math.round(plan.remaining.protein_g)}g left)`,
        `**Carbs:** ${Math.round(plan.consumed.carbs_g)}g / ${Math.round(plan.targets.carbs_g)}g (${Math.round(plan.remaining.carbs_g)}g left)`,
        `**Fat:** ${Math.round(plan.consumed.fat_g)}g / ${Math.round(plan.targets.fat_g)}g (${Math.round(plan.remaining.fat_g)}g left)`,
        `**Fiber:** ${Math.round(plan.consumed.fiber_g)}g / ${Math.round(plan.targets.fiber_g)}g (${Math.round(plan.remaining.fiber_g)}g left)`,
      ];
      appendBubble(
        'assistant',
        `Today's breakdown (${plan.takenCount}/4 meals logged):\n\n${lines.join('\n')}`
      );
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean || sending) return;
    setInput('');
    appendBubble('user', clean);

    const lower = clean.toLowerCase();
    if (/log.*snack|take.*snack/i.test(lower)) {
      await handleQuickAction('log_snack');
      return;
    }
    if (/macro|protein|carb|fat|fiber|breakdown|remaining/i.test(lower) && !/burger|samosa|pizza/i.test(lower)) {
      await handleQuickAction('macro_breakdown');
      return;
    }
    if (/today.*option|menu.*option|what.*available|swap/i.test(lower)) {
      await handleQuickAction('view_options');
      if (/swap|add/i.test(lower)) onOpenSwapModal();
      return;
    }

    if (disabled) {
      appendBubble('assistant', 'AI Coach chat is paused in view-only mode.');
      return;
    }

    setSending(true);
    try {
      const mealSummary = plan.meals
        .map((m) => `${m.label}: ${m.activeCombo} (${m.status})`)
        .join('; ');
      const contextPrompt = `${clean} (Context — Today's Meal Plan status: ${mealSummary}. Consumed ${plan.consumed.kcal}/${plan.targets.kcal} kcal, ${plan.consumed.protein_g}/${plan.targets.protein_g}g protein.)`;
      const res = await apiFetch<{ message: CoachMessage }>('/api/coach/chat', {
        method: 'POST',
        body: JSON.stringify({ message: contextPrompt, language }),
      });
      appendBubble('assistant', res.message.content);
    } catch {
      appendBubble(
        'assistant',
        `Today you have logged ${plan.takenCount}/4 meals (${plan.consumed.kcal} / ${plan.targets.kcal} kcal). Use "+ Add Meal" below to swap items from today's Daily Menu.`
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <aside
      className="nc-card flex flex-col overflow-hidden h-[560px] xl:h-[calc(100vh-116px)] xl:sticky xl:top-20"
      aria-label="AI Nutrition Coach"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b flex items-center gap-2.5" style={{ borderColor: 'var(--nc-border)' }}>
        <span
          className="w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0"
          style={{ backgroundColor: 'var(--nc-mint)', color: 'var(--nc-primary)' }}
          aria-hidden="true"
        >
          <Bot className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold leading-tight truncate">AI Nutrition Coach</h2>
          <p className="text-[11px] truncate" style={{ color: 'var(--nc-muted)' }}>
            Daily Menu &amp; macro guidance
          </p>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className="rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed max-w-[92%]"
              style={
                msg.role === 'user'
                  ? { backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }
                  : { backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }
              }
            >
              {renderBoldText(msg.text)}
            </div>
          </div>
        ))}
        {sending && (
          <div
            className="text-xs px-3 py-2 rounded-2xl w-fit"
            style={{ backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-muted)' }}
          >
            Reviewing today&apos;s meal plan...
          </div>
        )}
      </div>

      {/* Quick Action Chips */}
      <div className="px-3.5 pb-2.5 pt-1 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => handleQuickAction('log_snack')}
          className="w-full text-start text-xs font-semibold px-3 py-2 rounded-xl border inline-flex items-center justify-between gap-2 cursor-pointer transition-colors hover:opacity-90"
          style={{
            backgroundColor: 'var(--nc-bg)',
            borderColor: 'var(--nc-border)',
            color: 'var(--nc-text)',
          }}
        >
          <span className="truncate">Log afternoon snack</span>
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--nc-primary)' }} aria-hidden="true" />
        </button>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handleQuickAction('view_options')}
            className="flex-1 text-[11px] font-medium px-2.5 py-1.5 rounded-xl border whitespace-nowrap cursor-pointer hover:opacity-85"
            style={{
              backgroundColor: 'var(--nc-bg)',
              borderColor: 'var(--nc-border)',
              color: 'var(--nc-text)',
            }}
          >
            View today&apos;s options
          </button>
          <button
            type="button"
            onClick={() => handleQuickAction('macro_breakdown')}
            className="flex-1 text-[11px] font-medium px-2.5 py-1.5 rounded-xl border whitespace-nowrap cursor-pointer hover:opacity-85"
            style={{
              backgroundColor: 'var(--nc-bg)',
              borderColor: 'var(--nc-border)',
              color: 'var(--nc-text)',
            }}
          >
            Macro breakdown
          </button>
        </div>
      </div>

      {/* Input */}
      <form
        onSubmit={handleSend}
        className="p-3 border-t flex items-center gap-2"
        style={{ borderColor: 'var(--nc-border)' }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={disabled}
          placeholder={disabled ? 'View-only mode' : 'Ask about today’s meals...'}
          aria-label="Ask AI Nutrition Coach about today's meals"
          className="flex-1 min-w-0 px-3.5 py-2 rounded-full text-xs border outline-none disabled:opacity-60"
          style={{
            backgroundColor: 'var(--nc-surface-subtle)',
            borderColor: 'var(--nc-border)',
            color: 'var(--nc-text)',
          }}
        />
        <button
          type="submit"
          disabled={disabled || sending || !input.trim()}
          aria-label="Send message"
          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}
