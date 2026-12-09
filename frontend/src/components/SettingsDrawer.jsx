import { useEffect, useState } from 'react';
import {
  AppWindow,
  FolderOpen,
  Monitor,
  Moon,
  Play,
  Plus,
  Search,
  Shield,
  Sliders,
  Sun,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  addAllowedAppApi,
  disconnectSpotifyApi,
  fetchAllowedApps,
  fetchApiKeyStatus,
  fetchInstalledApps,
  fetchSpotifyStatus,
  getSpotifyAuthUrl,
  removeAllowedAppApi,
  saveApiKeys,
} from '../services/api.js';

const TABS = [
  { id: 'general', label: 'General', icon: Sliders },
  { id: 'voice', label: 'Voice', icon: Volume2 },
  { id: 'apps', label: 'Apps', icon: AppWindow },
  { id: 'privacy', label: 'Privacy', icon: Shield },
];

export default function SettingsDrawer({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  availableVoices = [],
  onPreviewVoice,
  isElectron = false,
  onClearHistory,
}) {
  const [activeTab, setActiveTab] = useState('general');
  const [nameDraft, setNameDraft] = useState(settings.userName || 'Boss');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearFeedback, setClearFeedback] = useState(null);

  const [allowedApps, setAllowedApps] = useState([]);
  const [installedApps, setInstalledApps] = useState([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [installedLoading, setInstalledLoading] = useState(false);
  const [appSearch, setAppSearch] = useState('');
  const [aliasesDraft, setAliasesDraft] = useState('');
  const [appsFeedback, setAppsFeedback] = useState(null);
  const [spotifyStatus, setSpotifyStatus] = useState({ configured: false, connected: false });

  const [keyStatus, setKeyStatus] = useState({
    hasGroqKey: false,
    hasGeminiKey: false,
    hasFreemodelKey: false,
    defaultProvider: 'groq',
    hasSpotifyClientId: false,
  });
  const [groqKeyDraft, setGroqKeyDraft] = useState('');
  const [geminiKeyDraft, setGeminiKeyDraft] = useState('');
  const [freemodelKeyDraft, setFreemodelKeyDraft] = useState('');
  const [spotifyClientIdDraft, setSpotifyClientIdDraft] = useState('');
  const [providerDraft, setProviderDraft] = useState('groq');
  const [keysFeedback, setKeysFeedback] = useState(null);
  const [savingKeys, setSavingKeys] = useState(false);

  const [voiceDraft, setVoiceDraft] = useState({
    voiceName: settings.voiceName || '',
    speechRate: settings.speechRate ?? 1,
    speechPitch: settings.speechPitch ?? 1.0,
    speechVolume: settings.speechVolume ?? 100,
  });
  const [voiceSaveFeedback, setVoiceSaveFeedback] = useState(null);
  const [previewingVoice, setPreviewingVoice] = useState(null);

  useEffect(() => {
    setNameDraft(settings.userName || 'Boss');
  }, [settings.userName]);

  useEffect(() => {
    setVoiceDraft({
      voiceName: settings.voiceName || '',
      speechRate: settings.speechRate ?? 1,
      speechPitch: settings.speechPitch ?? 1.0,
      speechVolume: settings.speechVolume ?? 100,
    });
  }, [settings.voiceName, settings.speechRate, settings.speechPitch, settings.speechVolume]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      setClearFeedback(null);
      setKeysFeedback(null);
      setVoiceSaveFeedback(null);
      return undefined;
    }
    fetchApiKeyStatus().then((st) => {
      if (st) {
        setKeyStatus(st);
        setProviderDraft(st.defaultProvider || 'groq');
      }
    });
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'apps') return undefined;
    let active = true;
    setAppsLoading(true);
    setAppsFeedback(null);
    fetchAllowedApps()
      .then((list) => {
        if (active) setAllowedApps(list);
      })
      .catch((err) => {
        if (active) setAppsFeedback({ type: 'error', text: err.message });
      })
      .finally(() => {
        if (active) setAppsLoading(false);
      });

    fetchSpotifyStatus().then((st) => {
      if (active) setSpotifyStatus(st);
    });

    if (installedApps.length === 0) {
      setInstalledLoading(true);
      fetchInstalledApps()
        .then((list) => {
          if (active) setInstalledApps(list);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setInstalledLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [isOpen, activeTab, installedApps.length]);

  if (!isOpen) return null;

  const parseAliasesInput = (raw) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleAddInstalledApp = async (app) => {
    setAppsFeedback(null);
    try {
      const created = await addAllowedAppApi({
        displayName: app.name,
        aliases: parseAliasesInput(aliasesDraft),
        type: app.type,
        target: app.target,
      });
      setAllowedApps((prev) => {
        const next = prev.filter((item) => item.key !== created.key);
        return [...next, created].sort((a, b) => a.displayName.localeCompare(b.displayName));
      });
      setAliasesDraft('');
      setAppsFeedback({ type: 'ok', text: `Added "${created.displayName}" to allowlist.` });
    } catch (err) {
      setAppsFeedback({ type: 'error', text: err.message });
    }
  };

  const handlePickExe = async () => {
    if (!window.assistantDesktop?.pickExecutable) return;
    setAppsFeedback(null);
    try {
      const picked = await window.assistantDesktop.pickExecutable();
      if (picked?.canceled || !picked?.filePath) return;
      const created = await addAllowedAppApi({
        displayName: picked.name,
        aliases: parseAliasesInput(aliasesDraft),
        type: 'exe',
        target: picked.filePath,
        cwd: picked.cwd,
      });
      setAllowedApps((prev) => {
        const next = prev.filter((item) => item.key !== created.key);
        return [...next, created].sort((a, b) => a.displayName.localeCompare(b.displayName));
      });
      setAliasesDraft('');
      setAppsFeedback({ type: 'ok', text: `Added "${created.displayName}" (.exe) to allowlist.` });
    } catch (err) {
      setAppsFeedback({ type: 'error', text: err.message });
    }
  };

  const handleRemoveApp = async (key, displayName) => {
    setAppsFeedback(null);
    try {
      await removeAllowedAppApi(key);
      setAllowedApps((prev) => prev.filter((item) => item.key !== key));
      setAppsFeedback({ type: 'ok', text: `Removed "${displayName}" from allowlist.` });
    } catch (err) {
      setAppsFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSaveKeys = async () => {
    setSavingKeys(true);
    setKeysFeedback(null);
    try {
      const payload = { defaultProvider: providerDraft };
      if (groqKeyDraft.trim()) payload.groqApiKey = groqKeyDraft.trim();
      if (geminiKeyDraft.trim()) payload.geminiApiKey = geminiKeyDraft.trim();
      if (freemodelKeyDraft.trim()) payload.freemodelApiKey = freemodelKeyDraft.trim();
      if (spotifyClientIdDraft.trim()) payload.spotifyClientId = spotifyClientIdDraft.trim();
      const updated = await saveApiKeys(payload);
      setKeyStatus(updated);
      setGroqKeyDraft('');
      setGeminiKeyDraft('');
      setFreemodelKeyDraft('');
      setSpotifyClientIdDraft('');
      setKeysFeedback({ type: 'ok', text: 'API keys saved and active.' });
    } catch (err) {
      setKeysFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingKeys(false);
    }
  };

  const allowedTargets = new Set(allowedApps.map((a) => a.target.toLowerCase()));
  const filteredInstalled = installedApps
    .filter((a) => !allowedTargets.has(a.target.toLowerCase()))
    .filter((a) => !appSearch.trim() || a.name.toLowerCase().includes(appSearch.trim().toLowerCase()))
    .slice(0, 25);

  const commitName = () => {
    const trimmed = nameDraft.trim() || 'Boss';
    setNameDraft(trimmed);
    if (trimmed !== settings.userName) {
      onUpdateSettings({ userName: trimmed });
    }
  };

  const handleClear = async () => {
    setClearing(true);
    setClearFeedback(null);
    try {
      await onClearHistory?.();
      setConfirmClear(false);
      setClearFeedback('All local conversation history cleared.');
    } catch (err) {
      setClearFeedback(err?.message || 'Failed to clear history.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Quixi Settings"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-[440px] flex-col border-l border-[#1f293d] bg-[#0b0e14] text-[#eef2f7] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1f293d] px-5 py-4">
          <div>
            <h2 className="m-0 text-base font-semibold">Settings</h2>
            <p className="m-0 mt-0.5 text-xs text-[#9aa7bd]">
              Customize Quixi&apos;s behavior, voice, and privacy
            </p>
          </div>
          <button
            type="button"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#1f293d] bg-[#111622] text-[#9aa7bd] hover:text-[#eef2f7]"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex gap-1.5 border-b border-[#1f293d] px-5 py-2.5">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#111622] text-[#9aa7bd] hover:bg-[#1e2638] hover:text-[#eef2f7]'
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {activeTab === 'general' && (
            <>
              <div>
                <label
                  htmlFor="quixi-user-name"
                  className="block text-xs font-medium text-[#9aa7bd]"
                >
                  What would you like to be called?
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="quixi-user-name"
                    type="text"
                    maxLength={40}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={commitName}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitName();
                    }}
                    placeholder="Boss"
                    className="flex-1 rounded-lg border border-[#1f293d] bg-[#111622] px-3 py-2 text-sm text-[#eef2f7] outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={commitName}
                    className="cursor-pointer rounded-lg border border-[#1f293d] bg-[#171e2e] px-3 py-2 text-xs font-medium text-[#eef2f7] hover:border-blue-500"
                  >
                    Save
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#6c7a93]">
                  Default is &quot;Boss&quot;. Quixi uses this in replies and greetings.
                </p>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#9aa7bd]">Theme</span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {[
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                  ].map(({ id, label, icon: Icon }) => {
                    const selected = settings.theme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdateSettings({ theme: id })}
                        className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          selected
                            ? 'border-blue-500 bg-blue-600/20 text-blue-400'
                            : 'border-[#1f293d] bg-[#111622] text-[#9aa7bd] hover:text-[#eef2f7]'
                        }`}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#1f293d] bg-[#111622] px-3.5 py-3">
                <div>
                  <div className="text-sm font-medium">Startup &amp; quit greetings</div>
                  <div className="text-xs text-[#6c7a93]">
                    Say &quot;Hi {settings.userName || 'Boss'}&quot; on start and &quot;Bye{' '}
                    {settings.userName || 'Boss'}&quot; on quit
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.greetingEnabled !== false}
                  onChange={(e) => onUpdateSettings({ greetingEnabled: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              {isElectron && (
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#1f293d] bg-[#111622] px-3.5 py-3">
                  <div>
                    <div className="text-sm font-medium">Start with Windows</div>
                    <div className="text-xs text-[#6c7a93]">
                      Launch Quixi minimized in the system tray on login
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.launchAtLogin)}
                    onChange={(e) => onUpdateSettings({ launchAtLogin: e.target.checked })}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              )}

              <div className="space-y-3 rounded-xl border border-[#1f293d] bg-[#111622] p-3.5">
                <div className="text-sm font-medium">API Keys &amp; AI Provider</div>
                <div>
                  <label htmlFor="quixi-provider" className="block text-[11px] text-[#9aa7bd]">
                    Default LLM Provider
                  </label>
                  <select
                    id="quixi-provider"
                    value={providerDraft}
                    onChange={(e) => setProviderDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#1f293d] bg-[#0b0e14] px-2.5 py-1.5 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                  >
                    <option value="groq">Groq</option>
                    <option value="freemodel">FreeModel</option>
                    <option value="gemini">Gemini</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="quixi-freemodel-key" className="block text-[11px] text-[#9aa7bd]">
                    FreeModel API Key {keyStatus.hasFreemodelKey ? '(Configured)' : '(Not set)'}
                  </label>
                  <input
                    id="quixi-freemodel-key"
                    type="password"
                    value={freemodelKeyDraft}
                    onChange={(e) => setFreemodelKeyDraft(e.target.value)}
                    placeholder={keyStatus.hasFreemodelKey ? 'Configured — paste to replace' : 'fm_...'}
                    className="mt-1 w-full rounded-lg border border-[#1f293d] bg-[#0b0e14] px-2.5 py-1.5 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="quixi-groq-key" className="block text-[11px] text-[#9aa7bd]">
                    Groq API Key {keyStatus.hasGroqKey ? '(Configured)' : '(Not set)'}
                  </label>
                  <input
                    id="quixi-groq-key"
                    type="password"
                    value={groqKeyDraft}
                    onChange={(e) => setGroqKeyDraft(e.target.value)}
                    placeholder={keyStatus.hasGroqKey ? 'Configured — paste to replace' : 'gsk_...'}
                    className="mt-1 w-full rounded-lg border border-[#1f293d] bg-[#0b0e14] px-2.5 py-1.5 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="quixi-gemini-key" className="block text-[11px] text-[#9aa7bd]">
                    Gemini API Key {keyStatus.hasGeminiKey ? '(Configured)' : '(Not set)'}
                  </label>
                  <input
                    id="quixi-gemini-key"
                    type="password"
                    value={geminiKeyDraft}
                    onChange={(e) => setGeminiKeyDraft(e.target.value)}
                    placeholder={keyStatus.hasGeminiKey ? 'Configured — paste to replace' : 'AIza... / AQ...'}
                    className="mt-1 w-full rounded-lg border border-[#1f293d] bg-[#0b0e14] px-2.5 py-1.5 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="quixi-spotify-id" className="block text-[11px] text-[#9aa7bd]">
                    Spotify Client ID (PKCE) {keyStatus.hasSpotifyClientId ? '(Configured)' : '(Optional)'}
                  </label>
                  <input
                    id="quixi-spotify-id"
                    type="text"
                    value={spotifyClientIdDraft}
                    onChange={(e) => setSpotifyClientIdDraft(e.target.value)}
                    placeholder={
                      keyStatus.hasSpotifyClientId ? 'Configured — paste to replace' : 'Spotify App Client ID'
                    }
                    className="mt-1 w-full rounded-lg border border-[#1f293d] bg-[#0b0e14] px-2.5 py-1.5 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingKeys}
                    onClick={handleSaveKeys}
                    className="cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingKeys ? 'Saving...' : 'Save Keys'}
                  </button>
                  {keysFeedback && (
                    <span
                      className={`text-[11px] ${
                        keysFeedback.type === 'error' ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {keysFeedback.text}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'voice' && (
            <>
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#1f293d] bg-[#111622] px-3.5 py-3">
                <div>
                  <div className="text-sm font-medium">Enable spoken responses</div>
                  <div className="text-xs text-[#6c7a93]">Allow Quixi to speak replies aloud</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.spokenResponsesEnabled !== false}
                  onChange={(e) => onUpdateSettings({ spokenResponsesEnabled: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#1f293d] bg-[#111622] px-3.5 py-3">
                <div>
                  <div className="text-sm font-medium">Automatic speech playback</div>
                  <div className="text-xs text-[#6c7a93]">
                    Automatically read new replies aloud
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoSpeechPlayback !== false}
                  onChange={(e) => onUpdateSettings({ autoSpeechPlayback: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-[#9aa7bd]">
                    Select Voice ({availableVoices.length + 1})
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      setPreviewingVoice(voiceDraft.voiceName || '__default__');
                      try {
                        await onPreviewVoice?.(voiceDraft);
                      } finally {
                        setPreviewingVoice(null);
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#1f293d] bg-[#171e2e] px-2.5 py-1 text-[11px] font-medium text-blue-400 hover:border-blue-500"
                  >
                    <Play size={11} aria-hidden="true" />
                    <span>Preview Selected</span>
                  </button>
                </div>

                <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-[#1f293d] bg-[#111622] p-2">
                  {[
                    { name: '', label: 'Default Neural Voice (Ava)', lang: 'en-US · Neural' },
                    ...availableVoices.map((v) => ({ name: v.name, label: v.name, lang: v.lang })),
                  ].map((v) => {
                    const selected = (voiceDraft.voiceName || '') === v.name;
                    const isThisPreviewing = previewingVoice === (v.name || '__default__');
                    return (
                      <div
                        key={v.name || '__default__'}
                        onClick={() => {
                          setVoiceDraft((prev) => ({ ...prev, voiceName: v.name }));
                          setVoiceSaveFeedback(null);
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                          selected
                            ? 'border-blue-500 bg-blue-600/15'
                            : 'border-transparent hover:bg-[#171e2e]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#eef2f7]">{v.label}</div>
                          <div className="truncate text-[10px] text-[#6c7a93]">{v.lang}</div>
                        </div>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            setPreviewingVoice(v.name || '__default__');
                            try {
                              await onPreviewVoice?.({ ...voiceDraft, voiceName: v.name });
                            } finally {
                              setPreviewingVoice(null);
                            }
                          }}
                          title={`Preview ${v.label}`}
                          aria-label={`Preview ${v.label}`}
                          className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border text-xs transition-colors ${
                            isThisPreviewing
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                              : 'border-[#1f293d] bg-[#0b0e14] text-blue-400 hover:border-blue-500'
                          }`}
                        >
                          <Play size={11} fill="currentColor" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#9aa7bd]">
                  <span>Speech Rate</span>
                  <span>{voiceDraft.speechRate}</span>
                </div>
                <input
                  type="range"
                  min={-10}
                  max={10}
                  step={1}
                  value={voiceDraft.speechRate}
                  onChange={(e) => {
                    setVoiceDraft((prev) => ({ ...prev, speechRate: Number(e.target.value) }));
                    setVoiceSaveFeedback(null);
                  }}
                  className="mt-1.5 w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#9aa7bd]">
                  <span>Speech Pitch (Web Voices)</span>
                  <span>{Number(voiceDraft.speechPitch).toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={voiceDraft.speechPitch}
                  onChange={(e) => {
                    setVoiceDraft((prev) => ({ ...prev, speechPitch: Number(e.target.value) }));
                    setVoiceSaveFeedback(null);
                  }}
                  className="mt-1.5 w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#9aa7bd]">
                  <span>Volume</span>
                  <span>{voiceDraft.speechVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={voiceDraft.speechVolume}
                  onChange={(e) => {
                    setVoiceDraft((prev) => ({ ...prev, speechVolume: Number(e.target.value) }));
                    setVoiceSaveFeedback(null);
                  }}
                  className="mt-1.5 w-full accent-blue-600"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateSettings(voiceDraft);
                    setVoiceSaveFeedback('Voice settings saved and applied.');
                  }}
                  className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Save Voice Settings
                </button>
                {voiceSaveFeedback && (
                  <span className="text-[11px] text-emerald-400">{voiceSaveFeedback}</span>
                )}
              </div>

              {isElectron && (
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#1f293d] bg-[#111622] px-3.5 py-3">
                  <div>
                    <div className="text-sm font-medium">Wake word (&quot;Hey Quixi&quot;)</div>
                    <div className="text-xs text-[#6c7a93]">
                      Listen in the background for &quot;Hey Quixi&quot; or &quot;OK Quixi&quot;
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.wakeWordEnabled !== false}
                    onChange={(e) => onUpdateSettings({ wakeWordEnabled: e.target.checked })}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              )}
            </>
          )}

          {activeTab === 'apps' && (
            <>
              <div className="rounded-xl border border-[#1f293d] bg-[#111622] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#eef2f7]">Spotify Integration</div>
                    <div className="mt-0.5 text-[11px] text-[#6c7a93]">
                      {!spotifyStatus.configured
                        ? 'Add your Spotify Client ID in General → API Keys'
                        : spotifyStatus.connected
                          ? 'Connected — auto-play songs & access playlists'
                          : 'Configured — click Connect to sign in with Spotify'}
                    </div>
                  </div>
                  {spotifyStatus.configured && (
                    spotifyStatus.connected ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await disconnectSpotifyApi();
                          setSpotifyStatus((prev) => ({ ...prev, connected: false }));
                        }}
                        className="shrink-0 cursor-pointer rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                      >
                        Disconnect
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => window.open(getSpotifyAuthUrl(), '_blank', 'noopener,noreferrer')}
                        className="shrink-0 cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Connect Spotify
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium">Allowed Applications</div>
                  <div className="text-xs text-[#6c7a93]">
                    Only apps listed here can be opened by Quixi
                  </div>
                </div>
                {isElectron && (
                  <button
                    type="button"
                    onClick={handlePickExe}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#1f293d] bg-[#171e2e] px-2.5 py-1.5 text-xs font-medium text-[#eef2f7] hover:border-blue-500"
                  >
                    <FolderOpen size={13} aria-hidden="true" />
                    <span>Browse .exe</span>
                  </button>
                )}
              </div>

              {appsFeedback && (
                <p
                  className={`m-0 text-xs ${
                    appsFeedback.type === 'error' ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {appsFeedback.text}
                </p>
              )}

              <div>
                <label htmlFor="quixi-app-aliases" className="block text-xs font-medium text-[#9aa7bd]">
                  Optional voice aliases for next added app (comma-separated)
                </label>
                <input
                  id="quixi-app-aliases"
                  type="text"
                  value={aliasesDraft}
                  onChange={(e) => setAliasesDraft(e.target.value)}
                  placeholder="e.g. calc, calculator"
                  className="mt-1.5 w-full rounded-lg border border-[#1f293d] bg-[#111622] px-3 py-1.5 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-[#9aa7bd]">
                  Add from installed Windows apps &amp; Steam games
                </div>
                <div className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute top-2.5 left-3 text-[#6c7a93]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder={
                      installedLoading ? 'Scanning installed apps...' : 'Search installed apps...'
                    }
                    className="w-full rounded-lg border border-[#1f293d] bg-[#111622] py-1.5 pr-3 pl-8 text-xs text-[#eef2f7] outline-none focus:border-blue-500"
                  />
                </div>
                <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[#1f293d] bg-[#111622] p-2">
                  {installedLoading ? (
                    <div className="py-2 text-center text-xs text-[#6c7a93]">
                      Scanning Start Menu apps...
                    </div>
                  ) : filteredInstalled.length === 0 ? (
                    <div className="py-2 text-center text-xs text-[#6c7a93]">
                      No matching apps found
                    </div>
                  ) : (
                    filteredInstalled.map((app) => (
                      <div
                        key={`${app.type}:${app.target}`}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[#171e2e]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#eef2f7]">
                            {app.name}
                          </div>
                          <div className="truncate text-[10px] text-[#6c7a93]">{app.type}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddInstalledApp(app)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-blue-600/20 px-2 py-1 text-[11px] font-medium text-blue-400 hover:bg-blue-600/30"
                        >
                          <Plus size={11} aria-hidden="true" />
                          <span>Add</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-[#9aa7bd]">
                  Currently Allowed ({allowedApps.length})
                </div>
                <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[#1f293d] bg-[#111622] p-2">
                  {appsLoading ? (
                    <div className="py-2 text-center text-xs text-[#6c7a93]">Loading...</div>
                  ) : allowedApps.length === 0 ? (
                    <div className="py-2 text-center text-xs text-[#6c7a93]">
                      No apps in allowlist yet
                    </div>
                  ) : (
                    allowedApps.map((app) => (
                      <div
                        key={app.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#1f293d] bg-[#0b0e14] px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-[#eef2f7]">
                              {app.displayName}
                            </span>
                            <span className="rounded bg-[#171e2e] px-1.5 py-0.5 text-[10px] text-[#9aa7bd]">
                              {app.type}
                            </span>
                          </div>
                          {Array.isArray(app.aliases) && app.aliases.length > 0 && (
                            <div className="mt-0.5 truncate text-[10px] text-[#6c7a93]">
                              Aliases: {app.aliases.join(', ')}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveApp(app.key, app.displayName)}
                          className="inline-flex shrink-0 cursor-pointer items-center rounded-md p-1 text-[#6c7a93] hover:bg-red-500/15 hover:text-red-400"
                          title={`Remove ${app.displayName}`}
                          aria-label={`Remove ${app.displayName}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              {isElectron && (
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#1f293d] bg-[#111622] px-3.5 py-3">
                  <div>
                    <div className="text-sm font-medium">Privacy mode (Mute mic)</div>
                    <div className="text-xs text-[#6c7a93]">
                      Immediately stops wake-word listening and blocks background mic capture
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.privacyMode)}
                    onChange={(e) => onUpdateSettings({ privacyMode: e.target.checked })}
                    className="h-4 w-4 accent-red-500"
                  />
                </label>
              )}

              <div className="rounded-xl border border-[#1f293d] bg-[#111622] p-4">
                <div className="text-sm font-medium">Conversation history</div>
                <p className="mt-1 text-xs text-[#6c7a93]">
                  Permanently delete all locally stored conversations and messages from SQLite.
                </p>

                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    <span>Clear conversation history</span>
                  </button>
                ) : (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={clearing}
                      onClick={handleClear}
                      className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {clearing ? 'Clearing...' : 'Confirm delete all'}
                    </button>
                    <button
                      type="button"
                      disabled={clearing}
                      onClick={() => setConfirmClear(false)}
                      className="cursor-pointer rounded-lg border border-[#1f293d] bg-[#171e2e] px-3 py-1.5 text-xs font-medium text-[#9aa7bd]"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {clearFeedback && (
                  <p className="mt-2.5 text-xs text-emerald-400">{clearFeedback}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
