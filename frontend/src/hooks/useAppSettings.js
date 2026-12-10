import { useCallback, useEffect, useState } from 'react';

const SETTINGS_STORAGE_KEY = 'quixi:settings';

export const DEFAULT_APP_SETTINGS = {
  userName: 'Boss',
  theme: 'dark',
  greetingEnabled: true,
  launchAtLogin: false,
  backgroundMode: true,
  autoSendChatVoice: false,
  spokenResponsesEnabled: true,
  autoSpeechPlayback: true,
  voiceName: '',
  speechRate: 1,
  speechPitch: 1.0,
  speechVolume: 100,
  wakeWordEnabled: true,
  globalShortcut: 'CommandOrControl+Shift+Space',
  privacyMode: false,
};

function loadBrowserSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_APP_SETTINGS };
}

function saveBrowserSettings(next) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
}

export function resolveEffectiveTheme(themeSetting) {
  if (themeSetting === 'light' || themeSetting === 'dark') {
    return themeSetting;
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function useAppSettings() {
  const isElectron = Boolean(typeof window !== 'undefined' && window.assistantDesktop?.isElectron);
  const [settings, setSettings] = useState(() => loadBrowserSettings());

  useEffect(() => {
    if (!isElectron) return undefined;

    let active = true;
    window.assistantDesktop.getSettings?.().then((loaded) => {
      if (active && loaded) {
        const merged = { ...DEFAULT_APP_SETTINGS, ...loaded };
        setSettings(merged);
        saveBrowserSettings(merged);
      }
    });

    const unsub = window.assistantDesktop.onSettingsChanged?.((next) => {
      if (next) {
        const merged = { ...DEFAULT_APP_SETTINGS, ...next };
        setSettings(merged);
        saveBrowserSettings(merged);
      }
    });

    return () => {
      active = false;
      unsub?.();
    };
  }, [isElectron]);

  // Apply Light / Dark / System theme immediately
  useEffect(() => {
    const apply = () => {
      const resolved = resolveEffectiveTheme(settings.theme);
      document.documentElement.dataset.theme = resolved;
    };
    apply();

    if (settings.theme !== 'system' || !window.matchMedia) {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [settings.theme]);

  const updateSettings = useCallback(
    async (patch) => {
      setSettings((prev) => {
        const optimistic = { ...prev, ...patch };
        saveBrowserSettings(optimistic);
        return optimistic;
      });

      if (isElectron && window.assistantDesktop?.updateSettings) {
        try {
          const persisted = await window.assistantDesktop.updateSettings(patch);
          if (persisted) {
            const merged = { ...DEFAULT_APP_SETTINGS, ...persisted };
            setSettings(merged);
            saveBrowserSettings(merged);
            return merged;
          }
        } catch {
          // Keep optimistic update on IPC error
        }
      }
      return null;
    },
    [isElectron]
  );

  return {
    isElectron,
    settings,
    updateSettings,
  };
}
