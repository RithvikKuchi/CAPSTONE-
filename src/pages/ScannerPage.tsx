import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Camera, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';

interface JunkScanInfo {
  junkId: number | null;
  name: string;
  sugarG: number;
  badKcal: number;
  caloriesKcal: number;
  sodiumMg: number;
  portionTip: string;
}

interface ScanCandidate {
  foodId: number;
  slug: string;
  name: string;
  confidence: number;
  portionGrams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  sugarG: number;
  sodiumMg: number;
  densityGPerMl: number;
  source: string;
  isJunk?: boolean;
  junkInfo?: JunkScanInfo | null;
}

type ScannerTab = 'scan' | 'upload';

function parseTab(raw: string | null): ScannerTab {
  if (raw === 'upload') return 'upload';
  return 'scan';
}

export function ScannerPage() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<ScannerTab>(parseTab(params.get('tab')));
  const { notify, bumpDataVersion, isViewOnly } = useApp();

  const [mealSlot, setMealSlot] = useState<'breakfast' | 'mid_morning' | 'lunch' | 'evening_snack' | 'dinner'>('lunch');
  const [scanResult, setScanResult] = useState<{ method: string; candidates: ScanCandidate[] } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  // Junk-food prompt state (asked once per scan, skipped if logged)
  const [junkPromptCandidate, setJunkPromptCandidate] = useState<ScanCandidate | null>(null);
  const [loggedCandidateIds, setLoggedCandidateIds] = useState<Set<number>>(new Set());
  const [promptHandled, setPromptHandled] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const startCamera = async (fallbackToUpload = false) => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Camera is unavailable in this browser. Switched to Upload so you can pick a food photo.';
      setCameraError(msg);
      if (fallbackToUpload) {
        setTab('upload');
        setParams({ tab: 'upload' });
      }
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraActive(true);
      }
    } catch {
      const msg = 'Camera access was denied or unavailable. Please upload a food photo instead.';
      setCameraError(msg);
      if (fallbackToUpload) {
        setTab('upload');
        setParams({ tab: 'upload' });
      }
    }
  };

  useEffect(() => {
    const next = parseTab(params.get('tab'));
    setTab(next);
  }, [params]);

  useEffect(() => {
    if (tab === 'scan') {
      startCamera(true);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [tab]);

  const switchTab = (next: ScannerTab) => {
    if (next !== 'scan') stopCamera();
    setTab(next);
    setParams({ tab: next });
  };

  const applyScanResponse = (res: { method: string; candidates: ScanCandidate[] }) => {
    setScanResult(res);
    setLoggedCandidateIds(new Set());
    setPromptHandled(false);
    const junkHit = res.candidates.find((c) => c.isJunk && c.junkInfo) || null;
    setJunkPromptCandidate(junkHit);
  };

  const handleLogFood = async (candidate: ScanCandidate) => {
    if (isViewOnly) {
      notify('View-only account cannot log food.', 'info');
      return;
    }
    try {
      await apiFetch('/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ foodId: candidate.foodId, grams: candidate.portionGrams, mealSlot }),
      });
      setLoggedCandidateIds((prev) => new Set(prev).add(candidate.foodId));
      if (junkPromptCandidate?.foodId === candidate.foodId) {
        setPromptHandled(true);
      }
      notify(`Logged ${candidate.name} (${candidate.portionGrams} g) to ${mealSlot.replace('_', ' ')}`);
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleJunkPromptAnswer = async (ateIt: boolean) => {
    if (!junkPromptCandidate) return;
    setPromptHandled(true);
    if (!ateIt) {
      notify('Got it — nothing was logged.', 'info');
      return;
    }
    if (isViewOnly) {
      notify('View-only account cannot log food.', 'info');
      return;
    }
    try {
      if (junkPromptCandidate.junkInfo?.junkId) {
        await apiFetch('/api/junk-food/log', {
          method: 'POST',
          body: JSON.stringify({ junkId: junkPromptCandidate.junkInfo.junkId, multiplier: 1 }),
        });
      } else {
        await apiFetch('/api/nutrition/log', {
          method: 'POST',
          body: JSON.stringify({ foodId: junkPromptCandidate.foodId, grams: junkPromptCandidate.portionGrams, mealSlot: 'junk' }),
        });
      }
      notify(`Logged ${junkPromptCandidate.junkInfo?.name || junkPromptCandidate.name} to your daily intake.`);
      bumpDataVersion();
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const captureFrameAndScan = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0, 640, 480);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    setPreviewUrl(dataUrl);
    setScanning(true);
    try {
      const res = await apiFetch<{ method: string; candidates: ScanCandidate[] }>('/api/food/scan', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: 'image/jpeg' }),
      });
      applyScanResponse(res);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setPreviewUrl(URL.createObjectURL(file));
    setScanning(true);
    const fd = new FormData();
    fd.append('image', file);
    try {
      const res = await apiFetch<{ method: string; candidates: ScanCandidate[] }>('/api/food/scan', {
        method: 'POST',
        body: fd,
      });
      applyScanResponse(res);
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const showJunkPrompt =
    Boolean(junkPromptCandidate) &&
    !promptHandled &&
    !loggedCandidateIds.has(junkPromptCandidate!.foodId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">AI Food Scanner</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nc-muted)' }}>
            Scan with your camera or upload a meal photo. Nutrition values come from our catalog — always confirm portions before logging.
          </p>
        </div>
        <div className="flex p-1 rounded-xl border self-start" style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}>
          {[
            { id: 'scan', label: 'Scan', icon: Camera },
            { id: 'upload', label: 'Upload', icon: Upload },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id as ScannerTab)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={
                tab === id
                  ? { backgroundColor: 'var(--nc-card)', color: 'var(--nc-primary)' }
                  : { color: 'var(--nc-muted)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SCAN / UPLOAD AREA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {tab === 'scan' ? (
          <div className="nc-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Live Camera Scan</h2>
                <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>
                  Point your camera at your meal and capture to identify it.
                </p>
              </div>
              <div className="flex gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => startCamera(false)}
                    className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                  >
                    Open Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={captureFrameAndScan}
                    disabled={scanning || isViewOnly}
                    className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                    style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                  >
                    {scanning ? 'Analyzing...' : 'Capture & Identify'}
                  </button>
                )}
              </div>
            </div>
            {cameraError && (
              <p className="text-xs p-3 rounded-xl border" style={{ borderColor: 'var(--nc-coral)', color: 'var(--nc-coral)' }}>
                {cameraError}
              </p>
            )}
            <div className="rounded-2xl overflow-hidden border bg-black/5 aspect-video max-h-[380px] flex items-center justify-center" style={{ borderColor: 'var(--nc-border)' }}>
              <video ref={videoRef} className={`w-full h-full object-cover ${cameraActive ? '' : 'hidden'}`} playsInline muted />
              {!cameraActive && (
                <div className="text-center p-6 text-xs" style={{ color: 'var(--nc-muted)' }}>
                  Click <strong>Open Camera</strong> to start live scanning, or switch to <strong>Upload</strong>.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="nc-card p-6 space-y-4">
            <h2 className="text-base font-bold">Upload Food Photo</h2>
            {cameraError && (
              <p className="text-xs p-3 rounded-xl border" style={{ borderColor: 'var(--nc-amber)', color: '#B45309' }}>
                {cameraError}
              </p>
            )}
            <label
              className="block border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors"
              style={{ borderColor: 'var(--nc-border)', backgroundColor: 'var(--nc-surface-subtle)' }}
            >
              <Upload className="w-7 h-7 mx-auto mb-2" style={{ color: 'var(--nc-primary)' }} />
              <span className="text-sm font-semibold block">Choose JPG, PNG, or WebP meal photo</span>
              <span className="text-xs block mt-1" style={{ color: 'var(--nc-muted)' }}>Max 5 MB · Matched to our nutrition catalog</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={isViewOnly}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
            {previewUrl && (
              <img src={previewUrl} alt="Uploaded food preview" className="w-full h-56 object-cover rounded-2xl border" style={{ borderColor: 'var(--nc-border)' }} />
            )}
          </div>
        )}

        {/* RESULTS + JUNK-FOOD PROMPT */}
        <div className="nc-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">Detected Candidates</h2>
            <select
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value as typeof mealSlot)}
              aria-label="Meal slot for logging"
              className="px-3 py-1.5 rounded-xl border text-xs font-semibold"
              style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
            >
              <option value="breakfast">Breakfast</option>
              <option value="mid_morning">Mid-morning</option>
              <option value="lunch">Lunch</option>
              <option value="evening_snack">Evening snack</option>
              <option value="dinner">Dinner</option>
            </select>
          </div>

          {showJunkPrompt && junkPromptCandidate?.junkInfo && (
            <div
              role="region"
              aria-label="Junk food check"
              className="p-4 rounded-2xl border space-y-3"
              style={{ backgroundColor: 'rgba(217,119,6,0.1)', borderColor: '#D97706' }}
            >
              <div className="flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
                <div>
                  <div className="font-bold text-sm">
                    Heads up: {junkPromptCandidate.junkInfo.name} looks like a treat or junk food
                  </div>
                  <p className="mt-0.5" style={{ color: 'var(--nc-muted)' }}>
                    Estimated <strong className="font-mono-num">{junkPromptCandidate.junkInfo.sugarG} g sugar</strong> ·{' '}
                    <strong className="font-mono-num">{junkPromptCandidate.junkInfo.badKcal} bad kcal</strong> (from sugar &amp; fat) ·{' '}
                    <strong className="font-mono-num">{junkPromptCandidate.junkInfo.caloriesKcal} kcal total</strong>.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold me-1">Did you eat this?</span>
                <button
                  type="button"
                  disabled={isViewOnly}
                  onClick={() => handleJunkPromptAnswer(true)}
                  className="px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => handleJunkPromptAnswer(false)}
                  className="px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer"
                  style={{ backgroundColor: 'var(--nc-card)', borderColor: 'var(--nc-border)', color: 'var(--nc-text)' }}
                >
                  No
                </button>
              </div>
            </div>
          )}

          {scanning && <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>Matching photo against food catalog...</p>}
          {!scanning && !scanResult && (
            <p className="text-xs" style={{ color: 'var(--nc-muted)' }}>
              Capture or upload a meal photo to view detected candidates with nutrition estimates.
            </p>
          )}
          {scanResult && (
            <div className="space-y-3">
              <p className="text-[11px]" style={{ color: 'var(--nc-muted)' }}>
                Classifier mode:{' '}
                {scanResult.method === 'gemini_vision_catalog_matched'
                  ? 'Vision AI matched to DB catalog'
                  : 'Manual confirmation fallback'}
              </p>
              {scanResult.candidates.map((c) => {
                const alreadyLogged = loggedCandidateIds.has(c.foodId);
                return (
                  <div
                    key={c.foodId}
                    className="p-3.5 rounded-2xl border flex items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--nc-surface-subtle)', borderColor: 'var(--nc-border)' }}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate flex items-center gap-1.5">
                        {c.name}
                        {c.isJunk && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                            Junk food
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num" style={{ color: 'var(--nc-muted)' }}>
                        Confidence {Math.round(c.confidence * 100)}% · ~{c.portionGrams}g · {c.caloriesKcal} kcal · P {c.proteinG}g · Sugar {c.sugarG}g
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isViewOnly || alreadyLogged}
                      onClick={() => handleLogFood(c)}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                      style={{ backgroundColor: 'var(--nc-primary)', color: 'var(--nc-primary-text)' }}
                    >
                      {alreadyLogged ? 'Logged' : 'Log'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
