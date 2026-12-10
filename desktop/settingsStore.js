import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_DESKTOP_SETTINGS = {
  // General
  userName: 'Boss',
  theme: 'dark', // 'light' | 'dark' | 'system'
  greetingEnabled: true,
  launchAtLogin: false,
  backgroundMode: true,
  autoSendChatVoice: false,

  // Voice
  spokenResponsesEnabled: true,
  autoSpeechPlayback: true,
  voiceName: '',
  speechRate: 1, // -10..10
  speechPitch: 1.0, // 0.5..2.0
  speechVolume: 100, // 0..100
  wakeWordEnabled: true,
  globalShortcut: 'CommandOrControl+Shift+Space',

  // Privacy
  privacyMode: false,
};

const VALID_THEMES = new Set(['light', 'dark', 'system']);

function sanitizeSettings(raw = {}) {
  const userName =
    typeof raw.userName === 'string' && raw.userName.trim()
      ? raw.userName.trim().slice(0, 40)
      : DEFAULT_DESKTOP_SETTINGS.userName;

  const theme = VALID_THEMES.has(raw.theme) ? raw.theme : DEFAULT_DESKTOP_SETTINGS.theme;

  const speechRateNum = Number(raw.speechRate);
  const speechRate = Number.isFinite(speechRateNum)
    ? Math.max(-10, Math.min(10, Math.round(speechRateNum)))
    : DEFAULT_DESKTOP_SETTINGS.speechRate;

  const speechPitchNum = Number(raw.speechPitch);
  const speechPitch = Number.isFinite(speechPitchNum)
    ? Math.max(0.5, Math.min(2.0, Math.round(speechPitchNum * 10) / 10))
    : DEFAULT_DESKTOP_SETTINGS.speechPitch;

  const speechVolumeNum = Number(raw.speechVolume);
  const speechVolume = Number.isFinite(speechVolumeNum)
    ? Math.max(0, Math.min(100, Math.round(speechVolumeNum)))
    : DEFAULT_DESKTOP_SETTINGS.speechVolume;

  return {
    userName,
    theme,
    greetingEnabled: Boolean(raw.greetingEnabled ?? DEFAULT_DESKTOP_SETTINGS.greetingEnabled),
    launchAtLogin: Boolean(raw.launchAtLogin ?? DEFAULT_DESKTOP_SETTINGS.launchAtLogin),
    backgroundMode: Boolean(raw.backgroundMode ?? DEFAULT_DESKTOP_SETTINGS.backgroundMode),
    autoSendChatVoice: Boolean(
      raw.autoSendChatVoice ?? DEFAULT_DESKTOP_SETTINGS.autoSendChatVoice
    ),
    spokenResponsesEnabled: Boolean(
      raw.spokenResponsesEnabled ?? DEFAULT_DESKTOP_SETTINGS.spokenResponsesEnabled
    ),
    autoSpeechPlayback: Boolean(
      raw.autoSpeechPlayback ?? DEFAULT_DESKTOP_SETTINGS.autoSpeechPlayback
    ),
    voiceName: typeof raw.voiceName === 'string' ? raw.voiceName.trim() : '',
    speechRate,
    speechPitch,
    speechVolume,
    wakeWordEnabled: Boolean(raw.wakeWordEnabled ?? DEFAULT_DESKTOP_SETTINGS.wakeWordEnabled),
    globalShortcut:
      typeof raw.globalShortcut === 'string' && raw.globalShortcut.trim()
        ? raw.globalShortcut.trim()
        : DEFAULT_DESKTOP_SETTINGS.globalShortcut,
    privacyMode: Boolean(raw.privacyMode ?? DEFAULT_DESKTOP_SETTINGS.privacyMode),
  };
}

export function createSettingsStore(userDataDir) {
  const filePath = path.join(userDataDir, 'quixi-settings.json');

  function read() {
    try {
      if (!fs.existsSync(filePath)) {
        return { ...DEFAULT_DESKTOP_SETTINGS };
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return sanitizeSettings(parsed && typeof parsed === 'object' ? parsed : {});
    } catch {
      return { ...DEFAULT_DESKTOP_SETTINGS };
    }
  }

  function write(next) {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
    } catch {
      // Non-fatal if settings file cannot be persisted
    }
  }

  function update(patch = {}) {
    const current = read();
    const next = sanitizeSettings({
      ...current,
      ...(patch && typeof patch === 'object' ? patch : {}),
    });
    write(next);
    return next;
  }

  return {
    filePath,
    read,
    update,
  };
}
