import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Power, SlidersHorizontal, Sun, WifiOff, X } from 'lucide-react';
import {
  DEFAULT_PRESET_ID,
  DEFAULT_SIGNATURE,
  DEMO_SCENES,
  OFF_PRESET,
  PRESETS,
} from './data/presets';
import {
  FogParams,
  OwnerSignature,
  PresetId,
  SliderKey,
  SourceKind,
  ThemeMode,
  ViewMode,
} from './types/fogLense';
import { ViewportStage, ViewportStageHandle } from './components/ViewportStage';
import { TuningPanel } from './components/TuningPanel';
import { OpenSourceModal } from './components/OpenSourceModal';
import { SafetyModal } from './components/SafetyModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/usePWAInstall';

const STORAGE_PARAMS_KEY = 'fog_lense_params_v1';
const STORAGE_PRESET_KEY = 'fog_lense_preset_v1';
const STORAGE_THEME_KEY = 'fog_lense_theme_v2';
const STORAGE_SAFETY_KEY = 'fog_lense_safety_ack_v1';

function getSystemTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function loadSavedThemeOverride(): ThemeMode | null {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function loadInitialPreset(): PresetId {
  try {
    const saved = localStorage.getItem(STORAGE_PRESET_KEY) as PresetId | null;
    if (saved && (saved === 'custom' || saved === 'off' || PRESETS.some((p) => p.id === saved))) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_PRESET_ID;
}

function loadInitialParams(): FogParams {
  const defaultPreset = PRESETS.find((p) => p.id === DEFAULT_PRESET_ID)!;
  try {
    const raw = localStorage.getItem(STORAGE_PARAMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FogParams>;
      return { ...defaultPreset.params, ...parsed };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...defaultPreset.params };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewSectionRef = useRef<HTMLElement | null>(null);
  const scenesSectionRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<ViewportStageHandle | null>(null);

  const [themeOverride, setThemeOverride] = useState<ThemeMode | null>(loadSavedThemeOverride);
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(getSystemTheme);
  const theme: ThemeMode = themeOverride ?? systemTheme;
  const signature: OwnerSignature = DEFAULT_SIGNATURE;
  const [activePresetId, setActivePresetId] = useState<PresetId>(loadInitialPreset);
  const lastActivePresetRef = useRef<Exclude<PresetId, 'custom' | 'off'>>(DEFAULT_PRESET_ID);
  const [params, setParams] = useState<FogParams>(loadInitialParams);

  const [sourceKind, setSourceKind] = useState<SourceKind>('demo');
  const [activeSceneId, setActiveSceneId] = useState<string>(DEMO_SCENES[0].id);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  // Default to draggable circular optical lens mode right on load
  const [viewMode, setViewMode] = useState<ViewMode>('lens');
  const [comparePos, setComparePos] = useState(0.5);
  const [lensPos, setLensPos] = useState(DEMO_SCENES[0].defaultLensPos);
  const [lensRadius, setLensRadius] = useState(0.24);

  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [pendingCameraStart, setPendingCameraStart] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  // Live-sync with OS / browser / mobile theme changes when no manual override is saved
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync Tailwind v4 `.dark` class and browser theme-color with active theme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#090B0E' : '#F4F6F9');
    }
  }, [theme]);

  // Persist user settings in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PARAMS_KEY, JSON.stringify(params));
      localStorage.setItem(STORAGE_PRESET_KEY, activePresetId);
    } catch {
      // Ignore quota errors
    }
  }, [params, activePresetId]);

  useEffect(() => {
    document.title = `${signature.appName} — Open-Source Fog & Night Visibility Aid`;
  }, [signature.appName]);

  // Clean up object URLs and camera streams on unmount
  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [uploadedUrl]);

  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cameraStream]);

  const stopCameraTracks = useCallback(() => {
    setCameraStream((prev) => {
      if (prev) {
        prev.getTracks().forEach((t) => t.stop());
      }
      return null;
    });
  }, []);

  const beginCameraStream = useCallback(
    async (facing: 'environment' | 'user', autoEnterFullscreen = false) => {
      if (autoEnterFullscreen) {
        viewportRef.current?.enterFullscreen(true);
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Live camera API is unavailable in this browser.');
        setSourceKind('camera');
        if (autoEnterFullscreen) {
          viewportRef.current?.exitFullscreen();
        }
        return;
      }

      stopCameraTracks();
      setCameraError(null);
      setSourceKind('camera');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facing },
            aspectRatio: { ideal: 16 / 9 },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        setCameraStream(stream);
        setCameraFacing(facing);
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Enable camera access in browser settings or upload a photo/video.'
            : 'Could not start the camera stream. Make sure no other app is using it.';
        setCameraError(msg);
        if (autoEnterFullscreen) {
          viewportRef.current?.exitFullscreen();
        }
      }
    },
    [stopCameraTracks]
  );

  const handleRequestCamera = useCallback(() => {
    let acked = false;
    try {
      acked = localStorage.getItem(STORAGE_SAFETY_KEY) === '1';
    } catch {
      acked = false;
    }

    if (!acked) {
      setPendingCameraStart(true);
      setSafetyModalOpen(true);
      return;
    }

    beginCameraStream(cameraFacing, true);
  }, [beginCameraStream, cameraFacing]);

  const handleSafetyAcknowledge = () => {
    try {
      localStorage.setItem(STORAGE_SAFETY_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setSafetyModalOpen(false);
    if (pendingCameraStart) {
      setPendingCameraStart(false);
      beginCameraStream(cameraFacing, true);
    }
  };

  const handleStopCamera = useCallback(() => {
    viewportRef.current?.exitFullscreen();
    stopCameraTracks();
    setCameraError(null);
    setSourceKind('demo');
  }, [stopCameraTracks]);

  const handleFlipCamera = useCallback(() => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    beginCameraStream(nextFacing, false);
  }, [beginCameraStream, cameraFacing]);

  const handleSelectPreset = useCallback((presetId: Exclude<PresetId, 'custom'>) => {
    if (presetId === 'off') {
      setActivePresetId('off');
      setParams({ ...OFF_PRESET.params });
      return;
    }
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    lastActivePresetRef.current = presetId;
    setActivePresetId(presetId);
    setParams({ ...preset.params });
  }, []);

  const handleToggleOff = useCallback(() => {
    if (activePresetId === 'off') {
      const restoreId = lastActivePresetRef.current;
      const preset = PRESETS.find((p) => p.id === restoreId) ?? PRESETS[0];
      setActivePresetId(preset.id);
      setParams({ ...preset.params });
      showToast(`${preset.name} enabled.`);
    } else {
      if (activePresetId !== 'custom') {
        lastActivePresetRef.current = activePresetId;
      }
      setActivePresetId('off');
      setParams({ ...OFF_PRESET.params });
      showToast('Enhancements off (Original view).');
    }
  }, [activePresetId, showToast]);

  const handleChangeParam = useCallback((key: SliderKey, value: number) => {
    setParams((prev) => ({ ...prev, [key]: value }));
    setActivePresetId('custom');
  }, []);

  const handleResetParams = useCallback(() => {
    const fallbackId =
      activePresetId === 'custom' || activePresetId === 'off'
        ? lastActivePresetRef.current
        : activePresetId;
    const preset = PRESETS.find((p) => p.id === fallbackId) ?? PRESETS[0];
    if (preset.id !== 'off') {
      lastActivePresetRef.current = preset.id;
    }
    setActivePresetId(preset.id);
    setParams({ ...preset.params });
    showToast(`Reset to ${preset.name}.`);
  }, [activePresetId, showToast]);

  const handleSelectDemoScene = (sceneId: string) => {
    const scene = DEMO_SCENES.find((s) => s.id === sceneId);
    if (!scene) return;
    viewportRef.current?.exitFullscreen();
    stopCameraTracks();
    setCameraError(null);
    setActiveSceneId(scene.id);
    setLensPos(scene.defaultLensPos);
    setSourceKind('demo');
    const recommended = PRESETS.find((p) => p.id === scene.defaultPresetId);
    if (recommended) {
      setActivePresetId(recommended.id);
      setParams({ ...recommended.params });
    }
    viewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleTriggerUpload = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    viewportRef.current?.exitFullscreen();
    stopCameraTracks();
    setCameraError(null);
    if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);

    const nextUrl = URL.createObjectURL(file);
    setUploadedUrl(nextUrl);
    setUploadedName(file.name);
    setSourceKind(file.type.startsWith('video/') ? 'video' : 'image');
    showToast(`Loaded ${file.name}`);
    e.target.value = '';
  };

  const openGithubModal = () => {
    setGithubModalOpen(true);
  };

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setThemeOverride(next);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const activeScene = DEMO_SCENES.find((s) => s.id === activeSceneId) ?? DEMO_SCENES[0];
  const activePresetObj =
    activePresetId === 'off' ? OFF_PRESET : PRESETS.find((p) => p.id === activePresetId);
  const activePresetLabel = activePresetObj ? activePresetObj.name : 'Custom';

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 dark:bg-[#090B0E] dark:text-[#F1F3F5] flex flex-col transition-colors duration-200">
      {/* Hidden file picker for photo/video testing */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Clean 3-zone Top Bar with subtle atmospheric rain animation */}
      <header className="sticky top-0 z-30 overflow-hidden bg-[#F4F6F9]/92 dark:bg-[#090B0E]/92 backdrop-blur-md border-b border-slate-200 dark:border-white/8 pt-safe">
        <div className="header-rain-layer" aria-hidden="true">
          {Array.from({ length: 22 }).map((_, i) => (
            <span key={i} className="rain-drop" />
          ))}
        </div>
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-6 sm:gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#viewport"
            onClick={(e) => {
              e.preventDefault();
              viewSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {signature.appName}
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#viewport"
              onClick={(e) => {
                e.preventDefault();
                viewSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Live View
            </a>
            <a
              href="#scenes"
              onClick={(e) => {
                e.preventDefault();
                scenesSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Demo Scenes
            </a>
            <button
              type="button"
              onClick={openGithubModal}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              GitHub
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingCameraStart(false);
                setSafetyModalOpen(true);
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Safety
            </button>
          </nav>

          {/* Zone 3: Theme switch + single primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-200/80 text-slate-700 hover:bg-slate-300/80 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14 transition-colors shrink-0 cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={sourceKind === 'camera' ? handleStopCamera : handleRequestCamera}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sourceKind === 'camera'
                  ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white/12 dark:text-white dark:hover:bg-white/18'
                  : 'bg-amber-500 text-[#090B0E] hover:bg-amber-400'
              }`}
            >
              {sourceKind === 'camera' ? 'Stop Camera' : 'Launch Camera'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-7 space-y-8">
        {/* Hero Optical Workbench */}
        <section id="viewport" ref={viewSectionRef} className="space-y-4">
          {/* Heading row placed above so left Preview and right Visibility Modes align top-to-bottom */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                <span className="fog-reveal-wrapper">
                  <span className="fog-reveal-text">
                    See clearer through fog, mist, rain and low light
                  </span>
                </span>
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={openGithubModal}
                className="md:hidden min-h-[38px] px-3 rounded-xl bg-slate-200/80 text-slate-800 hover:bg-slate-300/80 dark:bg-white/8 text-xs font-medium dark:text-slate-200 dark:hover:bg-white/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                GitHub
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_460px] gap-5 items-stretch">
            {/* Left Column: Live WebGL Viewport + Mobile Quick Mode Strip */}
            <div className="flex flex-col gap-3 min-w-0">
              <ViewportStage
                ref={viewportRef}
                sourceKind={sourceKind}
                demoImageSrc={activeScene.src}
                uploadedUrl={uploadedUrl}
                params={params}
                presetLabel={activePresetLabel}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                comparePos={comparePos}
                onComparePosChange={setComparePos}
                lensPos={lensPos}
                onLensPosChange={setLensPos}
                lensRadius={lensRadius}
                onLensRadiusChange={setLensRadius}
                cameraStream={cameraStream}
                cameraFacing={cameraFacing}
                cameraError={cameraError}
                onStartCamera={handleRequestCamera}
                onStopCamera={handleStopCamera}
                onFlipCamera={handleFlipCamera}
                onTriggerUpload={handleTriggerUpload}
                signature={signature}
                onSnapshotSaved={showToast}
              />

              {/* Mobile thumb-zone preset strip + Tune button */}
              <div className="lg:hidden flex items-center gap-2">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {PRESETS.map((preset) => {
                    const selected = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border cursor-pointer ${
                          selected
                            ? 'bg-amber-500 text-[#090B0E] border-amber-400'
                            : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100 dark:bg-[#12161C] dark:text-slate-200 dark:border-white/8 dark:hover:bg-[#191F28]'
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleToggleOff}
                  title={activePresetId === 'off' ? 'Turn enhancement back on' : 'Bypass enhancement (Original)'}
                  aria-label={activePresetId === 'off' ? 'Turn enhancement back on' : 'Bypass enhancement'}
                  aria-pressed={activePresetId === 'off'}
                  className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer ${
                    activePresetId === 'off'
                      ? 'bg-slate-900 text-amber-400 border-slate-900 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/50'
                      : 'bg-white border-slate-200 text-slate-600 dark:bg-[#181E27] dark:border-white/10 dark:text-slate-300'
                  }`}
                >
                  <Power className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(true)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-slate-900 dark:bg-[#181E27] dark:border-white/10 text-xs font-semibold dark:text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                  Tune
                </button>
              </div>
            </div>

            {/* Right Column: Equal-height, compact, scroll-free Visibility Modes panel */}
            <aside className="hidden lg:flex lg:flex-col rounded-2xl bg-white dark:bg-[#12161C] border border-slate-200 dark:border-white/8 shadow-sm dark:shadow-none p-4 h-full">
              <TuningPanel
                activePresetId={activePresetId}
                params={params}
                viewMode={viewMode}
                lensRadius={lensRadius}
                onChangeLensRadius={setLensRadius}
                onSelectPreset={handleSelectPreset}
                onToggleOff={handleToggleOff}
                onChangeParam={handleChangeParam}
                onReset={handleResetParams}
                compact
              />
            </aside>
          </div>
        </section>

        {/* Demo Fog Scenarios Section */}
        <section id="scenes" ref={scenesSectionRef} className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Test Scenarios
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Drag the optical lens or switch to Split mode to inspect dark-channel dehazing,
                lane marking highlights, and low-light shadow lift.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTriggerUpload}
              className="self-start sm:self-auto text-xs font-medium text-amber-600 hover:text-amber-500 dark:text-amber-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
            >
              Load your own photo or clip
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {DEMO_SCENES.map((scene) => {
              const isSelected = sourceKind === 'demo' && activeSceneId === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => handleSelectDemoScene(scene.id)}
                  className={`group text-left rounded-2xl overflow-hidden bg-white dark:bg-[#12161C] border shadow-sm dark:shadow-none transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-amber-500 dark:border-amber-500/70'
                      : 'border-slate-200 hover:border-slate-300 dark:border-white/8 dark:hover:border-white/20'
                  }`}
                >
                  <div className="relative aspect-[16/9] w-full bg-slate-900 overflow-hidden">
                    <img
                      src={scene.src}
                      alt={scene.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {scene.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {scene.condition}
                      </p>
                    </div>
                    {isSelected && (
                      <span className="text-xs font-medium text-amber-600 dark:text-amber-400 shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Open-Source & Capability Strip */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-slate-200 dark:border-white/8">
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              100% On-Device WebGL Engine
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Multi-pass GLSL shaders run local dark-channel veil estimation, separable Gaussian
              blur, adaptive contrast, denoising, and Sobel lane edge highlighting right on your
              GPU. Zero video ever leaves your device.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Free & Open Source on GitHub
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Licensed under {signature.license} with the static HTML app hosted on GitHub Pages
              and a free{' '}
              <span className="font-mono text-slate-800 dark:text-slate-200">.apk</span> file
              published on GitHub Releases.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Interactive Lens & Dual Theme
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Glide the circular Fog Lense directly over hazy scenes, sweep the Split divider, or
              switch smoothly between glare-free dark mode and crisp daylight light mode anytime.
            </p>
          </div>
        </section>
      </main>

      {/* Quiet Footer with User Signature */}
      <footer className="mt-10 border-t border-slate-200 dark:border-white/8 bg-white dark:bg-[#0B0E12]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="space-y-1">
            <p className="text-slate-800 dark:text-slate-200 font-medium">
              {signature.appName} · {signature.tagline}
            </p>
            <p>
              {signature.copyright}
              {signature.authorEmail.trim() ? ` · ${signature.authorEmail.trim()}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={openGithubModal}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              GitHub
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingCameraStart(false);
                setSafetyModalOpen(true);
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Safety Disclaimer
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Slide-Up Tuning Bottom Sheet */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-end bg-black/60 dark:bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Optical Tuning Controls"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] flex flex-col rounded-t-3xl bg-white dark:bg-[#12161C] border-t border-slate-200 dark:border-white/12 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-3 pb-2 flex flex-col items-center border-b border-slate-200 dark:border-white/8">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20 mb-2.5" />
              <div className="w-full px-5 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Optical Tuning
                </span>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  aria-label="Close tuning sheet"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5 pb-safe">
              <TuningPanel
                activePresetId={activePresetId}
                params={params}
                viewMode={viewMode}
                lensRadius={lensRadius}
                onChangeLensRadius={setLensRadius}
                onSelectPreset={handleSelectPreset}
                onToggleOff={handleToggleOff}
                onChangeParam={handleChangeParam}
                onReset={handleResetParams}
              />
            </div>
          </div>
        </div>
      )}

      {/* GitHub & Releases Modal */}
      <OpenSourceModal
        open={githubModalOpen}
        signature={signature}
        onClose={() => setGithubModalOpen(false)}
      />

      {/* Safety Notice Modal */}
      <SafetyModal
        open={safetyModalOpen}
        onClose={() => {
          setPendingCameraStart(false);
          setSafetyModalOpen(false);
        }}
        onAcknowledge={handleSafetyAcknowledge}
        acknowledgeLabel={pendingCameraStart ? 'Acknowledge & Start Camera' : 'I Understand'}
        signature={signature}
      />

      {/* Subtle Toast Confirmation */}
      {toastMsg && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-900 text-white dark:bg-[#1A2029] border border-slate-700 dark:border-white/15 px-4 py-2.5 text-xs font-medium shadow-xl pointer-events-none whitespace-nowrap">
          {toastMsg}
        </div>
      )}

      {/* Offline Mode Indicator */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-[#090B0E] shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          Offline Mode — Local Engine Active
        </div>
      )}
    </div>
  );
}
