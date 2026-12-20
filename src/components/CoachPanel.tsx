import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Mic, MicOff, Pause, Play, Send, Table2, Volume2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import type { CoachMessage } from '../types';

const SUGGESTION_CHIPS = [
  'Analyze Aloo Samosa',
  'Is a burger healthy?',
  'Suggest low-GI breakfast',
  'Review my lab report',
];

function renderFormattedCoachText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    const isBullet = /^[*-]\s+/.test(trimmed);
    const body = isBullet ? trimmed.replace(/^[*-]\s+/, '') : line;
    const parts = body.split(/(\*\*[^*]+\*\*)/g);
    const nodes = parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      return part.replace(/\*/g, '');
    });
    return (
      <span key={lineIdx} className={isBullet ? 'block ps-3 relative' : 'block'}>
        {isBullet && <span className="absolute start-0.5">•</span>}
        {nodes}
      </span>
    );
  });
}

export function CoachPanel({ onClose, fullPage = false }: { onClose?: () => void; fullPage?: boolean }) {
  const { t } = useTranslation();
  const { activeAccount, isViewOnly, language, pendingVoicePrompt, setPendingVoicePrompt, notify, dataVersion } = useApp();
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [paused, setPaused] = useState(false);
  const [tableViewIds, setTableViewIds] = useState<Record<number, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const accumulatedTranscriptRef = useRef('');

  useEffect(() => {
    if (!activeAccount) return;
    apiFetch<{ messages: CoachMessage[] }>('/api/coach/history')
      .then((res) => setMessages(res.messages))
      .catch(() => undefined);
  }, [activeAccount, dataVersion]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || sending) return;
    const tempMsg: CoachMessage = {
      id: Date.now(),
      role: 'user',
      content: clean,
      language,
      sources: [],
      mode: 'user',
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempMsg]);
    setInput('');
    setSending(true);
    try {
      const res = await apiFetch<{ message: CoachMessage }>('/api/coach/chat', {
        method: 'POST',
        body: JSON.stringify({ message: clean, language }),
      });
      setMessages((prev) => [...prev, res.message]);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (pendingVoicePrompt) {
      const prompt = pendingVoicePrompt;
      setPendingVoicePrompt(null);
      sendMessage(prompt);
    }
  }, [pendingVoicePrompt]);

  const startRecognitionSession = (preserveTranscript: boolean) => {
    type SpeechRecInstance = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      notify('Voice input is unavailable in this browser.', 'info');
      return;
    }
    if (!preserveTranscript) {
      accumulatedTranscriptRef.current = input.trim();
    }
    const rec = new SpeechRec();
    rec.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : language === 'te' ? 'te-IN' : language === 'ta' ? 'ta-IN' : language === 'ur' ? 'ur-PK' : 'en-IN';
    rec.continuous = true;
    rec.interimResults = false;
    recognitionRef.current = rec;
    setListening(true);
    setPaused(false);
    rec.onresult = (e) => {
      const parts: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const piece = e.results[i]?.[0]?.transcript?.trim();
        if (piece) parts.push(piece);
      }
      const combined = [accumulatedTranscriptRef.current, ...parts].filter(Boolean).join(' ').trim();
      setInput(combined);
    };
    rec.onerror = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    rec.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    rec.start();
  };

  const handleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setListening(false);
      setPaused(false);
      return;
    }
    startRecognitionSession(false);
  };

  const handleTogglePause = () => {
    if (paused) {
      startRecognitionSession(true);
    } else if (listening) {
      accumulatedTranscriptRef.current = input.trim();
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setListening(false);
      setPaused(true);
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) {
      notify('Speech synthesis is unavailable in this browser.', 'info');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/\*+/g, ''));
    utter.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : language === 'te' ? 'te-IN' : language === 'ta' ? 'ta-IN' : language === 'ur' ? 'ur-PK' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  return (
    <div
      className={`nc-card flex flex-col overflow-hidden ${fullPage ? 'h-[calc(100vh-140px)] min-h-[540px]' : 'h-[640px] sticky top-20'}`}
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b flex items-center justify-between gap-2" style={{ borderColor: 'var(--nc-border)' }}>
        <div className="min-w-0">
          <h3 className="text-sm font-bold truncate">{t('coach.title', 'AI Nutrition Coach')}</h3>
          <p className="text-[11px] truncate" style={{ color: 'var(--nc-muted)' }}>
            {activeAccount?.displayName || 'Active'} · Meal advice &amp; junk food analyzer
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Coach panel"
            className="p-1.5 rounded-full cursor-pointer"
            style={{ color: 'var(--nc-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <p className="text-xs text-center py-6" style={{ color: 'var(--nc-muted)' }}>
            Ask about your calories, allergies, meal swaps, or weekly trends.
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className="rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed max-w-[92%]"
              style={
                m.role === 'user'
                  ? { backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }
                  : { backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }
              }
            >
              <div className="space-y-1">{renderFormattedCoachText(m.content)}</div>
            </div>
            {m.role === 'assistant' && m.chartData && m.chartData.bars?.length > 0 && (() => {
              const showTable = Boolean(tableViewIds[m.id]);
              return (
                <div
                  className="mt-2 w-full max-w-[95%] rounded-2xl border p-3 space-y-2"
                  style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold">{m.chartData.title}</div>
                      <div className="text-[10px]" style={{ color: 'var(--nc-muted)' }}>{m.chartData.subtitle}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTableViewIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                      aria-pressed={showTable}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold shrink-0 cursor-pointer"
                      style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-text)' }}
                    >
                      <Table2 className="w-3 h-3" aria-hidden="true" />
                      {showTable ? 'Show chart' : 'Show as table'}
                    </button>
                  </div>
                  {showTable ? (
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="border-b" style={{ borderColor: 'var(--nc-border)', color: 'var(--nc-muted)' }}>
                          <th className="py-1 text-start font-semibold">Metric</th>
                          <th className="py-1 text-end font-semibold">Amount</th>
                          <th className="py-1 text-end font-semibold">% of daily limit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.chartData.bars.map((b) => (
                          <tr key={b.label} className="border-b last:border-b-0" style={{ borderColor: 'var(--nc-border)' }}>
                            <td className="py-1 font-medium">{b.label}</td>
                            <td className="py-1 text-end font-mono-num">{b.raw}</td>
                            <td className="py-1 text-end font-mono-num">{b.value}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div
                      className="w-full h-40"
                      role="img"
                      aria-label={`${m.chartData.title}. ${m.chartData.bars.map((b) => `${b.label}: ${b.raw} (${b.value}% of daily limit)`).join(', ')}`}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={m.chartData.bars} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                          <XAxis dataKey="label" tick={{ fontSize: 9, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 9, fill: 'var(--nc-muted)' }} axisLine={false} tickLine={false} unit="%" />
                          <Tooltip
                            formatter={(val, _name, item) => [`${val}% (${(item.payload as { raw: string }).raw})`, 'Daily Limit']}
                            contentStyle={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', borderRadius: '10px', fontSize: '11px' }}
                          />
                          <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={30}>
                            {m.chartData.bars.map((entry, idx) => (
                              <Cell key={idx} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  {m.chartData.swapComparison && m.chartData.swapComparison.length === 2 && (
                    <div className="pt-2 border-t text-[10px]" style={{ borderColor: 'var(--nc-border)' }}>
                      <div className="font-semibold mb-1" style={{ color: 'var(--nc-muted)' }}>Calorie Swap Comparison</div>
                      <div className="space-y-1">
                        {m.chartData.swapComparison.map((s) => {
                          const maxK = Math.max(...m.chartData!.swapComparison!.map((x) => x.kcal), 1);
                          return (
                            <div key={s.name} className="flex items-center gap-2">
                              <span className="w-28 truncate font-medium">{s.name}</span>
                              <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--nc-ring-track)' }}>
                                <div className="h-full rounded-full" style={{ width: `${Math.round((s.kcal / maxK) * 100)}%`, backgroundColor: s.color }} />
                              </div>
                              <span className="font-mono-num font-bold w-14 text-end">{s.kcal} kcal</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
            {m.role === 'assistant' && (
              <div className="flex items-center gap-2 mt-1 px-1 text-[10px]" style={{ color: 'var(--nc-muted)' }}>
                {m.sources.length > 0 && <span>Sources: {m.sources.join(', ')}</span>}
                <button
                  type="button"
                  onClick={() => speak(m.content)}
                  aria-label="Read coach reply aloud"
                  className="inline-flex items-center gap-0.5 hover:underline cursor-pointer"
                  style={{ color: 'var(--nc-primary)' }}
                >
                  <Volume2 className="w-3 h-3" />
                  Listen
                </button>
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="text-xs px-3 py-2 rounded-2xl w-fit" style={{ backgroundColor: 'var(--nc-surface-subtle)', color: 'var(--nc-muted)' }}>
            Checking your nutrition logs...
          </div>
        )}
      </div>

      {/* Suggestions */}
      <div className="px-3 pb-2 flex flex-wrap gap-1.5">
        {SUGGESTION_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => sendMessage(chip)}
            className="text-[11px] font-medium px-2.5 py-1 rounded-full border cursor-pointer hover:opacity-85 transition-opacity"
            style={{ backgroundColor: 'var(--nc-bg)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t flex items-center gap-2"
        style={{ borderColor: 'var(--nc-border)' }}
      >
        <button
          type="button"
          onClick={handleVoice}
          disabled={isViewOnly}
          aria-pressed={listening}
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 border cursor-pointer disabled:opacity-50"
          style={{
            backgroundColor: listening ? 'var(--nc-coral)' : 'var(--nc-surface-subtle)',
            borderColor: 'var(--nc-border)',
            color: listening ? '#fff' : 'var(--nc-primary)',
          }}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        {(listening || paused) && (
          <button
            type="button"
            onClick={handleTogglePause}
            aria-pressed={paused}
            aria-label={paused ? 'Resume listening' : 'Pause listening'}
            title={paused ? 'Resume listening' : 'Pause listening (releases microphone)'}
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 border cursor-pointer"
            style={{
              backgroundColor: paused ? 'var(--nc-primary)' : 'var(--nc-surface-subtle)',
              borderColor: 'var(--nc-border)',
              color: paused ? 'var(--nc-primary-text)' : 'var(--nc-text)',
            }}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        )}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isViewOnly}
          placeholder={isViewOnly ? 'View-only mode (Coach disabled)' : t('coach.placeholder', 'Ask about meals, labs, or analyze junk food...')}
          aria-label={t('coach.placeholder', 'Ask your nutrition coach')}
          className="flex-1 min-w-0 px-3.5 py-2 rounded-full text-xs border outline-none disabled:opacity-60"
          style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
        />
        <button
          type="submit"
          disabled={isViewOnly || sending || !input.trim()}
          aria-label="Send message"
          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
      <div className="px-3 pb-2 text-[10px] text-center" style={{ color: 'var(--nc-muted)' }}>
        Voice uses browser speech API (audio may be processed by browser vendor). Educational only.
      </div>
    </div>
  );
}
