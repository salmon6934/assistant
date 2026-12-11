import electron from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { createSettingsStore } from './settingsStore.js';

const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = electron;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const HAS_PACKAGED_RESOURCES =
  app.isPackaged &&
  fs.existsSync(path.join(process.resourcesPath, 'frontend', 'dist', 'index.html'));
const RESOURCES_ROOT = HAS_PACKAGED_RESOURCES ? process.resourcesPath : REPO_ROOT;
const FRONTEND_DIST_HTML = path.join(RESOURCES_ROOT, 'frontend', 'dist', 'index.html');
const BACKEND_ROOT = path.join(RESOURCES_ROOT, 'backend');
const BACKEND_ENTRY = path.join(BACKEND_ROOT, 'src', 'server.js');

const DEV_SERVER_URL = process.env.ELECTRON_RENDERER_URL || 'http://localhost:5173';
const BACKEND_URL = process.env.ASSISTANT_BACKEND_URL || 'http://localhost:3001';
const IS_DEV = process.argv.includes('--dev') || process.env.ELECTRON_DEV === '1';
const START_IN_BACKGROUND =
  process.argv.includes('--background') || process.argv.includes('--tray');
const OVERLAY_HTML = path.join(__dirname, 'overlay.html');
const OVERLAY_WIDTH = 220;
const OVERLAY_HEIGHT = 220;

const START_GREETINGS = [
  (name) => `Hi ${name}, what's up?`,
  (name) => `Hey ${name}, I'm ready whenever you are.`,
  (name) => `Online and listening, ${name}.`,
  (name) => `Good to see you, ${name}. What are we working on?`,
  (name) => `Quixi is up and running, ${name}.`,
  (name) => `Ready for action, ${name}.`,
  (name) => `Hey ${name}, just say the word.`,
  (name) => `All systems go, ${name}.`,
  (name) => `At your service, ${name}.`,
  (name) => `Hey ${name}, what can I help you with today?`,
];

const STOP_GREETINGS = [
  (name) => `Bye ${name}.`,
  (name) => `See you later, ${name}.`,
  (name) => `Catch you later, ${name}.`,
  (name) => `Powering down, ${name}.`,
  (name) => `Take care, ${name}.`,
  (name) => `Signing off, ${name}.`,
  (name) => `Until next time, ${name}.`,
  (name) => `Have a great one, ${name}.`,
  (name) => `Quixi out, ${name}.`,
  (name) => `Talk soon, ${name}.`,
];

function pickRandomGreeting(list, userName = 'Boss') {
  const safeName = typeof userName === 'string' && userName.trim() ? userName.trim() : 'Boss';
  const fn = list[Math.floor(Math.random() * list.length)];
  return fn(safeName);
}

let mainWindow = null;
let overlayWindow = null;
let tray = null;
let backendProcess = null;
let isQuitting = false;
let didSpeakGoodbye = false;
let settingsStore = null;
let registeredShortcut = null;
let privacyBannerTimer = null;
let overlayHideTimer = null;
let activeConversationId = crypto.randomUUID();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createTrayIcon() {
  const customCandidates = [
    path.join(__dirname, 'assets', 'tray.png'),
    path.join(__dirname, 'assets', 'assistant.ico'),
  ];
  for (const candidate of customCandidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) {
        return img;
      }
    }
  }

  const size = 32;
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const outerR = 13.5;
  const innerR = 5.5;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const dist = Math.hypot(x - cx, y - cy);
      const px = rowStart + 1 + x * 4;
      if (dist <= innerR) {
        // Bright cyan core
        raw[px] = 56;
        raw[px + 1] = 189;
        raw[px + 2] = 248;
        raw[px + 3] = 255;
      } else if (dist <= outerR) {
        // Indigo badge ring
        raw[px] = 79;
        raw[px + 1] = 70;
        raw[px + 2] = 229;
        raw[px + 3] = 255;
      } else {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}

function checkUrlReady(url, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBackendRunning() {
  const healthUrl = `${BACKEND_URL}/api/health`;
  if (await checkUrlReady(healthUrl)) {
    return;
  }

  if (!fs.existsSync(BACKEND_ENTRY)) {
    return;
  }

  const userDataDir = app.getPath('userData');
  const packagedEnv = HAS_PACKAGED_RESOURCES
    ? {
      DATABASE_PATH: path.join(userDataDir, 'assistant.db'),
      APP_ALLOWLIST_PATH: path.join(userDataDir, 'apps.json'),
    }
    : {};

  backendProcess = spawn(process.execPath, [BACKEND_ENTRY], {
    cwd: BACKEND_ROOT,
    env: {
      ...process.env,
      ...packagedEnv,
      ELECTRON_RUN_AS_NODE: '1',
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  for (let i = 0; i < 20; i += 1) {
    if (await checkUrlReady(healthUrl, 500)) {
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function playVoicePhrase(text, voiceOpts = {}) {
  if (overlayWindow && !overlayWindow.isDestroyed() && Object.keys(voiceOpts).length === 0) {
    try {
      await overlayWindow.webContents.executeJavaScript(
        `(async () => {
          if (typeof playTts === 'function') {
            await playTts(${JSON.stringify(String(text))}, { force: true });
            await desktop?.setOverlayState({ phase: 'idle' });
            return true;
          }
          return false;
        })()`
      );
      return true;
    } catch {
      // Fall back to direct playback below
    }
  }

  const targetWin =
    overlayWindow && !overlayWindow.isDestroyed()
      ? overlayWindow
      : mainWindow && !mainWindow.isDestroyed()
        ? mainWindow
        : null;
  if (!targetWin) return false;

  const settings = getCurrentSettings() || {};
  const payload = JSON.stringify({
    text: String(text),
    backendUrl: BACKEND_URL,
    voice: voiceOpts.voice ?? settings.voiceName ?? '',
    rate: Number.isFinite(Number(voiceOpts.rate)) ? Number(voiceOpts.rate) : (settings.speechRate ?? 1),
    pitch: Number.isFinite(Number(voiceOpts.pitch))
      ? Number(voiceOpts.pitch)
      : (settings.speechPitch ?? 1.0),
    volume: Number.isFinite(Number(voiceOpts.volume))
      ? Number(voiceOpts.volume)
      : (settings.speechVolume ?? 100),
    userName: settings.userName || 'Boss',
  });

  try {
    return await targetWin.webContents.executeJavaScript(`(async () => {
      const { text, backendUrl, voice, rate, pitch, volume, userName } = ${payload};
      const mapRate = (r) => {
        const c = Math.max(-10, Math.min(10, Number(r) || 0));
        return c >= 0 ? Number((1 + (c / 10) * 1.0).toFixed(2)) : Number((1 + (c / 10) * 0.5).toFixed(2));
      };

      const getWebVoices = () => new Promise((resolve) => {
        if (!window.speechSynthesis) return resolve([]);
        const existing = window.speechSynthesis.getVoices() || [];
        if (existing.length > 0) return resolve(existing);
        const timer = setTimeout(() => resolve(window.speechSynthesis.getVoices() || []), 350);
        window.speechSynthesis.onvoiceschanged = () => {
          clearTimeout(timer);
          resolve(window.speechSynthesis.getVoices() || []);
        };
      });

      try {
        const webVoices = await getWebVoices();
        const isEdgeOrDefault = !voice || voice.endsWith('Neural');
        const matchedWeb = !isEdgeOrDefault && voice ? webVoices.find((v) => v.name === voice) : null;
        if (matchedWeb) {
          await new Promise((resolve) => {
            const u = new SpeechSynthesisUtterance(text.replace(/,\\s+/g, ' '));
            if (matchedWeb) u.voice = matchedWeb;
            u.rate = mapRate(rate);
            u.pitch = Math.max(0.5, Math.min(2.0, Number(pitch ?? 1.0)));
            u.volume = Math.max(0, Math.min(1, Number(volume ?? 100) / 100));
            u.onend = () => resolve();
            u.onerror = () => resolve();
            window.speechSynthesis.speak(u);
          });
          return true;
        }

        const res = await fetch(backendUrl + '/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voice, rate, volume, userName }),
        });
        if (!res.ok) return false;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        await new Promise((resolve) => {
          const done = () => {
            URL.revokeObjectURL(url);
            resolve();
          };
          audio.addEventListener('ended', done, { once: true });
          audio.addEventListener('error', done, { once: true });
          audio.play().catch(done);
        });
        return true;
      } catch {
        return false;
      }
    })()`);
  } catch {
    return false;
  }
}

async function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    await createMainWindow();
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('desktop:window-state', { visible: true, minimized: false });
}

function hideMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.close();
}

function getCurrentSettings() {
  return settingsStore ? settingsStore.read() : null;
}

function applyLoginItemSettings(launchAtLogin) {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(launchAtLogin),
      path: process.execPath,
      args: [__dirname, '--background'],
    });
  } catch {
    // Non-fatal in environments where login item registration is restricted
  }
}

async function setOverlayState(state = { phase: 'idle' }) {
  if (privacyBannerTimer) {
    clearTimeout(privacyBannerTimer);
    privacyBannerTimer = null;
  }
  if (overlayHideTimer) {
    clearTimeout(overlayHideTimer);
    overlayHideTimer = null;
  }

  const phase = state?.phase || 'idle';
  if (phase === 'idle') {
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      overlayWindow.webContents.send('desktop:overlay-state', { phase: 'idle' });
      overlayHideTimer = setTimeout(() => {
        overlayHideTimer = null;
        if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
          overlayWindow.hide();
        }
      }, 240);
    }
    return;
  }

  if (!overlayWindow || overlayWindow.isDestroyed()) {
    await createOverlayWindow();
  }
  if (!overlayWindow || overlayWindow.isDestroyed()) return;

  const primary = screen.getPrimaryDisplay();
  const area = primary.workArea;
  const x = Math.round(area.x + (area.width - OVERLAY_WIDTH) / 2);
  const y = area.y + 14;
  overlayWindow.setBounds({ x, y, width: OVERLAY_WIDTH, height: OVERLAY_HEIGHT });

  overlayWindow.webContents.send('desktop:overlay-state', state);
  if (!overlayWindow.isVisible()) {
    overlayWindow.showInactive();
  }

  if (phase === 'privacy') {
    privacyBannerTimer = setTimeout(() => {
      setOverlayState({ phase: 'idle' });
    }, 1800);
  }
}

function triggerVoiceFromBackground(source = 'shortcut') {
  const settings = getCurrentSettings();
  if (settings?.privacyMode) {
    setOverlayState({ phase: 'privacy' });
    return { ok: false, reason: 'PRIVACY_MODE' };
  }

  setOverlayState({
    phase: 'listening',
    title: 'Quixi is listening...',
    subtitle: 'Speak your command',
    level: 0.35,
  });

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('desktop:activate-voice', { source });
  }
  return { ok: true };
}

function registerConfiguredShortcut(shortcut) {
  if (registeredShortcut) {
    try {
      globalShortcut.unregister(registeredShortcut);
    } catch {
      // Ignore unregister errors
    }
    registeredShortcut = null;
  }

  if (!shortcut) return false;
  try {
    const ok = globalShortcut.register(shortcut, () => {
      triggerVoiceFromBackground('shortcut');
    });
    if (ok) {
      registeredShortcut = shortcut;
    }
    return ok;
  } catch {
    return false;
  }
}

function prewarmDesktopTtsCache(settings, { clear = false } = {}) {
  if (!settings || settings.spokenResponsesEnabled === false) return;
  const safeName =
    typeof settings.userName === 'string' && settings.userName.trim()
      ? settings.userName.trim()
      : 'Boss';
  const greetingPhrases = [
    ...START_GREETINGS.map((fn) => fn(safeName)),
    ...STOP_GREETINGS.map((fn) => fn(safeName)),
  ];

  fetch(`${BACKEND_URL}/api/voice/tts/prewarm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      voice: settings.voiceName || '',
      rate: Number(settings.speechRate ?? 1),
      volume: Number(settings.speechVolume ?? 100),
      userName: safeName,
      phrases: greetingPhrases,
      clear,
    }),
  }).catch(() => {
    // Ignore prewarm failures (e.g., offline)
  });
}

function updateAndBroadcastSettings(patch) {
  if (!settingsStore) return null;
  const prev = settingsStore.read();
  const next = settingsStore.update(patch);

  if (next.launchAtLogin !== prev.launchAtLogin) {
    applyLoginItemSettings(next.launchAtLogin);
  }
  if (next.globalShortcut !== prev.globalShortcut) {
    registerConfiguredShortcut(next.globalShortcut);
  }
  if (next.privacyMode) {
    setOverlayState({ phase: 'idle' });
  }
  if (next.voiceName !== prev.voiceName) {
    prewarmDesktopTtsCache(next, { clear: true });
  }

  rebuildTrayMenu();
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('desktop:settings-changed', next);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:settings-changed', next);
  }
  return next;
}

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const settings = getCurrentSettings() || {
    privacyMode: false,
    wakeWordEnabled: true,
    launchAtLogin: false,
    globalShortcut: 'CommandOrControl+Shift+Space',
  };

  const tooltip = settings.privacyMode
    ? 'Quixi — Privacy Mode (Mic Muted)'
    : settings.wakeWordEnabled
      ? 'Quixi — Listening for "Hey Quixi"'
      : 'Quixi';
  tray.setToolTip(tooltip);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show Quixi',
      click: () => showMainWindow(),
    },
    {
      label: 'Hide to Tray',
      click: () => hideMainWindow(),
    },
    {
      label: 'Listen Now (Ctrl+Shift+Space)',
      enabled: !settings.privacyMode,
      click: () => triggerVoiceFromBackground('tray'),
    },
    { type: 'separator' },
    {
      label: 'Privacy Mode (Mute Mic)',
      type: 'checkbox',
      checked: settings.privacyMode,
      click: (item) => updateAndBroadcastSettings({ privacyMode: item.checked }),
    },
    {
      label: 'Wake Word ("Hey Quixi")',
      type: 'checkbox',
      checked: settings.wakeWordEnabled,
      click: (item) => updateAndBroadcastSettings({ wakeWordEnabled: item.checked }),
    },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: settings.launchAtLogin,
      click: (item) => updateAndBroadcastSettings({ launchAtLogin: item.checked }),
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray() {
  if (tray) return tray;
  tray = new Tray(createTrayIcon());
  rebuildTrayMenu();

  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      hideMainWindow();
    } else {
      showMainWindow();
    }
  });

  return tray;
}

async function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;

  const primary = screen.getPrimaryDisplay();
  const area = primary.workArea;
  const x = Math.round(area.x + (area.width - OVERLAY_WIDTH) / 2);
  const y = area.y + 14;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  overlayWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('file://')) {
      event.preventDefault();
    }
  });
  await overlayWindow.loadFile(OVERLAY_HTML);
  return overlayWindow;
}

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 760,
    minHeight: 540,
    show: false,
    title: 'Quixi',
    backgroundColor: '#09090b',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (
      !START_IN_BACKGROUND &&
      !process.argv.includes('--headless-smoke') &&
      !process.argv.includes('--smoke-test')
    ) {
      mainWindow.show();
    }
  });

  mainWindow.on('minimize', () => {
    mainWindow?.webContents.send('desktop:window-state', {
      visible: mainWindow.isVisible(),
      minimized: true,
    });
  });

  mainWindow.on('restore', () => {
    mainWindow?.webContents.send('desktop:window-state', {
      visible: true,
      minimized: false,
    });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedDev = targetUrl.startsWith(DEV_SERVER_URL);
    const allowedFile = targetUrl.startsWith('file://');
    if (!allowedDev && !allowedFile) {
      event.preventDefault();
    }
  });

  const devReady = IS_DEV || (await checkUrlReady(DEV_SERVER_URL, 600));
  if (devReady && (await checkUrlReady(DEV_SERVER_URL, 800))) {
    await mainWindow.loadURL(DEV_SERVER_URL);
  } else if (fs.existsSync(FRONTEND_DIST_HTML)) {
    await mainWindow.loadFile(FRONTEND_DIST_HTML);
  } else {
    await mainWindow.loadURL(
      'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        '<html><body style="background:#09090b;color:#e4e4e7;font-family:sans-serif;padding:2rem;"><h2>Frontend build not found</h2><p>Run <code>npm --prefix frontend run build</code> or start Vite dev server.</p></body></html>'
      )
    );
  }
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-info', () => ({
    isElectron: true,
    version: app.getVersion(),
    platform: process.platform,
    backendUrl: BACKEND_URL,
    conversationId: activeConversationId,
  }));

  ipcMain.handle('desktop:show-window', async () => {
    await showMainWindow();
    return { ok: true };
  });

  ipcMain.handle('desktop:hide-to-tray', () => {
    hideMainWindow();
    return { ok: true };
  });

  ipcMain.handle('desktop:minimize-window', () => {
    mainWindow?.minimize();
    return { ok: true };
  });

  ipcMain.handle('desktop:quit-app', () => {
    isQuitting = true;
    app.quit();
    return { ok: true };
  });

  ipcMain.handle('desktop:get-settings', () => getCurrentSettings());

  ipcMain.handle('desktop:update-settings', (_event, patch) => {
    return updateAndBroadcastSettings(patch);
  });

  ipcMain.handle('desktop:set-overlay-state', async (_event, state) => {
    await setOverlayState(state);
    return { ok: true };
  });

  ipcMain.handle('desktop:set-conversation-id', (_event, id) => {
    if (typeof id === 'string' && id.trim()) {
      activeConversationId = id.trim();
    }
    return activeConversationId;
  });

  ipcMain.handle('desktop:notify-conversation-updated', (_event, id) => {
    if (typeof id === 'string' && id.trim()) {
      activeConversationId = id.trim();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:conversation-updated', activeConversationId);
    }
    return { ok: true };
  });

  ipcMain.handle('desktop:set-main-recording', (_event, recording) => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('desktop:main-recording', Boolean(recording));
    }
    return { ok: true };
  });

  ipcMain.handle('desktop:open-section', (_event, section) => {
    showMainWindow();
    if (mainWindow && !mainWindow.isDestroyed() && typeof section === 'string' && section.trim()) {
      mainWindow.webContents.send('desktop:navigate-section', section.trim());
    }
    return { ok: true };
  });

  ipcMain.handle('desktop:pick-exe', async () => {
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Application (.exe)',
      properties: ['openFile'],
      filters: [{ name: 'Windows Applications', extensions: ['exe'] }],
    });
    if (res.canceled || !res.filePaths?.[0]) {
      return { canceled: true };
    }
    const filePath = res.filePaths[0];
    return {
      canceled: false,
      filePath,
      cwd: path.dirname(filePath),
      name: path.basename(filePath, path.extname(filePath)),
    };
  });

  ipcMain.handle('desktop:log-wake', (_event, msg) => {
    try {
      const logPath = path.join(app.getPath('userData'), 'wake.log');
      fs.appendFileSync(logPath, `${new Date().toISOString()} ${String(msg)}\n`, 'utf8');
    } catch {
      // Ignore logging errors
    }
    return { ok: true };
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    settingsStore = createSettingsStore(app.getPath('userData'));
    const initialSettings = settingsStore.read();
    applyLoginItemSettings(initialSettings.launchAtLogin);

    registerIpcHandlers();
    createTray();
    await createOverlayWindow();
    const shortcutOk = registerConfiguredShortcut(initialSettings.globalShortcut);

    await ensureBackendRunning();
    prewarmDesktopTtsCache(initialSettings, { clear: true });
    startReminderPoller();

    if (!START_IN_BACKGROUND || process.argv.includes('--smoke-test')) {
      if (!process.argv.includes('--simulate-wake')) {
        await createMainWindow();
      }
    }

    if (
      !process.argv.includes('--smoke-test') &&
      !process.argv.includes('--simulate-wake') &&
      initialSettings.greetingEnabled &&
      initialSettings.spokenResponsesEnabled
    ) {
      playVoicePhrase(pickRandomGreeting(START_GREETINGS, initialSettings.userName));
    }

    if (process.argv.includes('--simulate-wake')) {
      try {
        const userName = initialSettings.userName || 'Boss';
        await overlayWindow.webContents.executeJavaScript(`(async () => {
          await playTts('Yes ${userName}?');
          await desktop?.setOverlayState({
            phase: 'listening',
            title: 'Quixi is listening...',
            subtitle: 'Speak your command',
            level: 0.45,
          });
        })()`);
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await setOverlayState({ phase: 'idle' });
        console.log('SIMULATE_WAKE_DONE', { prompt: `Yes ${userName}?` });
        isQuitting = true;
        didSpeakGoodbye = true;
        app.quit();
        return;
      } catch (err) {
        console.error('SIMULATE_WAKE_ERROR', err);
        isQuitting = true;
        didSpeakGoodbye = true;
        app.exit(1);
        return;
      }
    }

    if (process.argv.includes('--smoke-test')) {
      try {
        const probe = await mainWindow.webContents.executeJavaScript(`(async () => {
          const info = await window.assistantDesktop.getAppInfo();
          const settings = await window.assistantDesktop.getSettings();
          await window.assistantDesktop.setOverlayState({ phase: 'listening', level: 0.5 });
          await window.assistantDesktop.setOverlayState({ phase: 'idle' });
          return {
            hasDesktopBridge: Boolean(window.assistantDesktop?.isElectron),
            hasRequire: typeof window.require !== 'undefined',
            hasProcess: typeof window.process !== 'undefined',
            hasBuffer: typeof window.Buffer !== 'undefined',
            info,
            settings,
            title: document.title,
          };
        })()`);

        const trayOk = Boolean(tray && !tray.isDestroyed());
        const overlayOk = Boolean(overlayWindow && !overlayWindow.isDestroyed());
        if (
          !probe.hasDesktopBridge ||
          probe.hasRequire ||
          probe.hasProcess ||
          probe.hasBuffer ||
          !probe.info?.isElectron ||
          !probe.settings?.globalShortcut ||
          !trayOk ||
          !overlayOk
        ) {
          console.error('ELECTRON_SMOKE_FAILED', { probe, trayOk, overlayOk, shortcutOk });
          isQuitting = true;
          app.exit(1);
          return;
        }

        console.log('ELECTRON_SMOKE_PASSED', { probe, trayOk, overlayOk, shortcutOk });
        isQuitting = true;
        app.quit();
      } catch (err) {
        console.error('ELECTRON_SMOKE_ERROR', err);
        isQuitting = true;
        app.exit(1);
      }
    }
  });

  let reminderPollTimer = null;
  let reminderPollInFlight = false;

  function stopReminderPoller() {
    if (reminderPollTimer) {
      clearInterval(reminderPollTimer);
      reminderPollTimer = null;
    }
  }

  function startReminderPoller() {
    stopReminderPoller();
    if (process.argv.includes('--smoke-test') || process.argv.includes('--simulate-wake')) {
      return;
    }

    const checkReminders = async () => {
      if (reminderPollInFlight || isQuitting) return;
      reminderPollInFlight = true;
      try {
        const res = await fetch(`${BACKEND_URL}/api/tasks/reminders/poll`, {
          method: 'POST',
        });
        if (!res.ok) return;
        const data = await res.json();
        const due = Array.isArray(data?.reminders) ? data.reminders : [];
        if (due.length === 0) return;

        const settings = getCurrentSettings() || {};
        const userName = settings.userName || 'Boss';
        for (const task of due) {
          if (Notification.isSupported()) {
            new Notification({
              title: 'Quixi Reminder',
              body: task.title,
              icon: fs.existsSync(TRAY_ICON_PATH) ? TRAY_ICON_PATH : undefined,
            }).show();
          }
          if (settings.spokenResponsesEnabled !== false && !settings.privacyMode) {
            await playVoicePhrase(`Reminder: ${task.title}, ${userName}.`);
          }
        }
      } catch {
        // Ignore transient reminder poll errors
      } finally {
        reminderPollInFlight = false;
      }
    };

    reminderPollTimer = setInterval(checkReminders, 30_000);
  }

  app.on('will-quit', () => {
    stopReminderPoller();
    globalShortcut.unregisterAll();
  });

  app.on('before-quit', async (event) => {
    isQuitting = true;
    const settings = getCurrentSettings() || {};
    if (
      !didSpeakGoodbye &&
      !process.argv.includes('--smoke-test') &&
      settings.greetingEnabled !== false &&
      settings.spokenResponsesEnabled !== false
    ) {
      event.preventDefault();
      didSpeakGoodbye = true;
      const userName = settings.userName || 'Boss';
      await Promise.race([
        playVoicePhrase(pickRandomGreeting(STOP_GREETINGS, userName)),
        new Promise((resolve) => setTimeout(resolve, 7000)),
      ]);
      if (backendProcess && !backendProcess.killed) {
        backendProcess.kill();
      }
      app.exit(0);
      return;
    }
    if (backendProcess && !backendProcess.killed) {
      backendProcess.kill();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) {
      app.quit();
    }
  });
}
