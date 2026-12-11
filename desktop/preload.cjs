const { contextBridge, ipcRenderer } = require('electron');

const VALID_RECEIVE_CHANNELS = new Set([
  'desktop:window-state',
  'desktop:settings-changed',
  'desktop:activate-voice',
  'desktop:overlay-state',
  'desktop:conversation-updated',
  'desktop:main-recording',
  'desktop:navigate-section',
]);

function subscribe(channel, callback) {
  if (typeof callback !== 'function' || !VALID_RECEIVE_CHANNELS.has(channel)) {
    return () => {};
  }
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('assistantDesktop', {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('desktop:get-info'),
  showWindow: () => ipcRenderer.invoke('desktop:show-window'),
  hideToTray: () => ipcRenderer.invoke('desktop:hide-to-tray'),
  minimizeWindow: () => ipcRenderer.invoke('desktop:minimize-window'),
  quitApp: () => ipcRenderer.invoke('desktop:quit-app'),
  getSettings: () => ipcRenderer.invoke('desktop:get-settings'),
  updateSettings: (patch) => ipcRenderer.invoke('desktop:update-settings', patch),
  setOverlayState: (state) => ipcRenderer.invoke('desktop:set-overlay-state', state),
  setConversationId: (id) => ipcRenderer.invoke('desktop:set-conversation-id', id),
  notifyConversationUpdated: (id) => ipcRenderer.invoke('desktop:notify-conversation-updated', id),
  setMainRecording: (recording) => ipcRenderer.invoke('desktop:set-main-recording', recording),
  openSection: (section) => ipcRenderer.invoke('desktop:open-section', section),
  pickExecutable: () => ipcRenderer.invoke('desktop:pick-exe'),
  logWake: (msg) => ipcRenderer.invoke('desktop:log-wake', msg),
  onWindowState: (callback) => subscribe('desktop:window-state', callback),
  onSettingsChanged: (callback) => subscribe('desktop:settings-changed', callback),
  onActivateVoice: (callback) => subscribe('desktop:activate-voice', callback),
  onOverlayState: (callback) => subscribe('desktop:overlay-state', callback),
  onConversationUpdated: (callback) => subscribe('desktop:conversation-updated', callback),
  onMainRecording: (callback) => subscribe('desktop:main-recording', callback),
  onNavigateSection: (callback) => subscribe('desktop:navigate-section', callback),
});
