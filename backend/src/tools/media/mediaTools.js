import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { openUrlInBrowser } from '../web/openWebsite.js';
import {
  listUserPlaylists,
  playPlaylistByName,
  playTrackByQuery,
} from './spotifyService.js';

const execFileAsync = promisify(execFile);
const EXPLORER_EXE = 'C:\\Windows\\explorer.exe';
const POWERSHELL_EXE = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const YOUTUBE_VIDEO_ID_RE = /"videoId":"([a-zA-Z0-9_-]{11})"/;

const MEDIA_KEY_CODES = {
  play_pause: 0xb3,
  next: 0xb0,
  previous: 0xb1,
  stop: 0xb2,
};

const VOLUME_COM_CS = `
using System;
using System.Runtime.InteropServices;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr pNotify);
  int UnregisterControlChangeNotify(IntPtr pNotify);
  int GetChannelCount(out uint pnChannelCount);
  int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int GetMasterVolumeLevel(out float pfLevelDB);
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
  int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
  int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
  int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumerator {}

public class SystemVolumeControl {
  private static IAudioEndpointVolume GetEndpoint() {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice dev;
    Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out dev));
    var iid = typeof(IAudioEndpointVolume).GUID;
    object volObj;
    Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out volObj));
    return (IAudioEndpointVolume)volObj;
  }
  public static float GetVolume() {
    float scalar;
    Marshal.ThrowExceptionForHR(GetEndpoint().GetMasterVolumeLevelScalar(out scalar));
    return scalar;
  }
  public static void SetVolume(float scalar) {
    Marshal.ThrowExceptionForHR(GetEndpoint().SetMasterVolumeLevelScalar(scalar, Guid.Empty));
  }
  public static void SetMute(bool muted) {
    Marshal.ThrowExceptionForHR(GetEndpoint().SetMute(muted, Guid.Empty));
  }
}
`;

function launchUri(uri, spawnFn = spawn) {
  return new Promise((resolve, reject) => {
    const child = spawnFn(EXPLORER_EXE, [uri], {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide: false,
    });

    if (typeof child?.once !== 'function') {
      child?.unref?.();
      resolve();
      return;
    }

    let settled = false;
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      child.unref?.();
      resolve();
    });
  });
}

async function resolveFirstYouTubeVideoUrl(query, fetchFn = fetch) {
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  try {
    const res = await fetchFn(searchUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return { url: searchUrl, directVideo: false };
    const html = await res.text();
    const match = html.match(YOUTUBE_VIDEO_ID_RE);
    if (match?.[1]) {
      return {
        url: `https://www.youtube.com/watch?v=${match[1]}`,
        directVideo: true,
      };
    }
  } catch {
    // Fall back to search results URL on network/timeout errors
  }
  return { url: searchUrl, directVideo: false };
}

export function createPlayYoutubeVideoTool({ fetchFn = fetch, spawnFn = spawn } = {}) {
  return {
    name: 'play_youtube_video',
    description:
      'Searches YouTube for a specific video or topic and opens the top matching video directly in Brave Browser.',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'The YouTube video title, creator, or search query to open.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async execute({ query }) {
      const cleanQuery = String(query || '').trim();
      if (!cleanQuery) {
        const err = new Error('YouTube query must be a non-empty string.');
        err.code = 'INVALID_YOUTUBE_QUERY';
        throw err;
      }

      const resolved = await resolveFirstYouTubeVideoUrl(cleanQuery, fetchFn);
      const opened = openUrlInBrowser(resolved.url, spawnFn);
      return {
        opened: true,
        directVideo: resolved.directVideo,
        query: cleanQuery,
        url: opened.url,
        browser: opened.browser,
        message: resolved.directVideo
          ? `Opened YouTube video for "${cleanQuery}".`
          : `Opened YouTube search for "${cleanQuery}".`,
      };
    },
  };
}

export function createPlaySpotifySongTool({ spawnFn = spawn, fetchFn = fetch, dbProvider } = {}) {
  return {
    name: 'play_spotify_song',
    description:
      'Plays a specific song on Spotify (auto-plays via Spotify Web API when connected, or opens Spotify search if not connected).',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Song title and/or artist name to play on Spotify.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async execute({ query }) {
      const cleanQuery = String(query || '').trim();
      if (!cleanQuery) {
        const err = new Error('Spotify song query must be a non-empty string.');
        err.code = 'INVALID_SPOTIFY_QUERY';
        throw err;
      }

      return playTrackByQuery(cleanQuery, { spawnFn, fetchFn, dbProvider });
    },
  };
}

export function createListSpotifyPlaylistsTool({ fetchFn = fetch, dbProvider } = {}) {
  return {
    name: 'list_spotify_playlists',
    description: 'Lists the user’s personal Spotify playlists (requires Spotify to be connected).',
    permissionLevel: 'read',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum number of playlists to return (default 20).',
        },
      },
      required: [],
      additionalProperties: false,
    },
    async execute({ limit = 20 } = {}) {
      const playlists = await listUserPlaylists(limit, { fetchFn, dbProvider });
      return { playlists, count: playlists.length };
    },
  };
}

export function createPlaySpotifyPlaylistTool({ spawnFn = spawn, fetchFn = fetch, dbProvider } = {}) {
  return {
    name: 'play_spotify_playlist',
    description:
      'Finds and plays one of the user’s personal Spotify playlists by name (requires Spotify to be connected).',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description: 'Name (or partial name) of the user’s Spotify playlist.',
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
    async execute({ name }) {
      const cleanName = String(name || '').trim();
      if (!cleanName) {
        const err = new Error('Playlist name must be a non-empty string.');
        err.code = 'INVALID_PLAYLIST_NAME';
        throw err;
      }
      return playPlaylistByName(cleanName, { spawnFn, fetchFn, dbProvider });
    },
  };
}

export const playYoutubeVideoTool = createPlayYoutubeVideoTool();
export const playSpotifySongTool = createPlaySpotifySongTool();
export const listSpotifyPlaylistsTool = createListSpotifyPlaylistsTool();
export const playSpotifyPlaylistTool = createPlaySpotifyPlaylistTool();

async function sendMediaVirtualKey(vkCode, count = 1, execFileFn = execFileAsync) {
  const safeVk = Number(vkCode);
  const safeCount = Math.max(1, Math.min(10, Math.round(Number(count) || 1)));
  const script = [
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class MediaKeySender {',
    '  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);',
    '}',
    '"@',
    `for ($i = 0; $i -lt ${safeCount}; $i++) {`,
    `  [MediaKeySender]::keybd_event(${safeVk}, 0, 0, [UIntPtr]::Zero)`,
    `  [MediaKeySender]::keybd_event(${safeVk}, 0, 2, [UIntPtr]::Zero)`,
    '}',
  ].join('\n');

  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  await execFileFn(
    POWERSHELL_EXE,
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 8000 }
  );
}

function buildVolumeScript(bodyLines) {
  return [
    "$cs = @'",
    VOLUME_COM_CS.trim(),
    "'@",
    'Add-Type -TypeDefinition $cs',
    ...bodyLines,
  ].join('\n');
}

async function setSystemMute(muted, execFileFn = execFileAsync) {
  const script = buildVolumeScript([`[SystemVolumeControl]::SetMute($${muted ? 'true' : 'false'})`]);
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  await execFileFn(
    POWERSHELL_EXE,
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 8000 }
  );
}

async function setSystemVolumeScalar(scalar, execFileFn = execFileAsync) {
  const clamped = Math.max(0, Math.min(1, Number(scalar)));
  const muteLine = clamped === 0 ? '[SystemVolumeControl]::SetMute($true)' : '[SystemVolumeControl]::SetMute($false)';
  const script = buildVolumeScript([
    `[SystemVolumeControl]::SetVolume([float]${clamped.toFixed(2)})`,
    muteLine,
  ]);
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  await execFileFn(
    POWERSHELL_EXE,
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 8000 }
  );
}

async function adjustSystemVolumeByDelta(deltaScalar, execFileFn = execFileAsync) {
  const unmuteLine = deltaScalar > 0 ? '[SystemVolumeControl]::SetMute($false)' : '';
  const script = buildVolumeScript(
    [
      '$cur = [SystemVolumeControl]::GetVolume()',
      `$next = [Math]::Max(0.0, [Math]::Min(1.0, $cur + (${Number(deltaScalar).toFixed(2)})))`,
      '[SystemVolumeControl]::SetVolume([float]$next)',
      unmuteLine,
      'Write-Output ([Math]::Round($next * 10, 1))',
    ].filter(Boolean)
  );
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const res = await execFileFn(
    POWERSHELL_EXE,
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 8000 }
  );
  const parsed = Number(String(res?.stdout || '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

export function createMediaControlTool({ execFileFn = execFileAsync } = {}) {
  return {
    name: 'media_control',
    description:
      'Controls system-wide media playback and Windows master volume on a 1 to 10 scale (play_pause, next, previous, stop, set_volume, volume_up, volume_down, mute, unmute).',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [...Object.keys(MEDIA_KEY_CODES), 'set_volume', 'volume_up', 'volume_down', 'mute', 'unmute'],
          description:
            'Media action: play_pause, next, previous, stop, set_volume, volume_up, volume_down, mute, or unmute.',
        },
        level: {
          type: 'number',
          minimum: 0,
          maximum: 10,
          description:
            'Target volume on a scale of 1 to 10 (0 = mute, 1 = 10%, 5 = 50%, 10 = 100%). Required when action is set_volume.',
        },
        steps: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          description:
            'Number of 1-to-10 scale steps for volume_up or volume_down (default 1 = 10%).',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    async execute({ action, level, steps }) {
      if (action === 'mute' || action === 'unmute') {
        const muted = action === 'mute';
        await setSystemMute(muted, execFileFn);
        return {
          ok: true,
          action,
          muted,
          message: muted ? 'System audio muted.' : 'System audio unmuted.',
        };
      }

      if (action === 'set_volume') {
        const num = Number(level);
        if (!Number.isFinite(num) || num < 0 || num > 10) {
          const err = new Error('Field "level" must be a number between 0 and 10 for set_volume.');
          err.code = 'INVALID_VOLUME_LEVEL';
          throw err;
        }
        const scalar = num / 10;
        await setSystemVolumeScalar(scalar, execFileFn);
        return {
          ok: true,
          action,
          level: num,
          percent: Math.round(scalar * 100),
          message: `Volume set to ${num} out of 10 (${Math.round(scalar * 100)}%).`,
        };
      }

      if (action === 'volume_up' || action === 'volume_down') {
        const stepCount = Math.max(1, Math.min(10, Math.round(Number(steps) || 1)));
        const delta = (action === 'volume_up' ? 1 : -1) * (stepCount / 10);
        const newLevel = await adjustSystemVolumeByDelta(delta, execFileFn);
        return {
          ok: true,
          action,
          steps: stepCount,
          ...(newLevel !== null ? { level: newLevel } : {}),
          message:
            newLevel !== null
              ? `Volume ${action === 'volume_up' ? 'increased' : 'decreased'} to ${newLevel} out of 10.`
              : `Executed media action: ${action}.`,
        };
      }

      const vk = MEDIA_KEY_CODES[action];
      if (!vk) {
        const err = new Error(`Unsupported media control action: "${action}".`);
        err.code = 'INVALID_MEDIA_ACTION';
        throw err;
      }

      await sendMediaVirtualKey(vk, 1, execFileFn);

      return {
        ok: true,
        action,
        steps: 1,
        message: `Executed media action: ${action}.`,
      };
    },
  };
}

export const mediaControlTool = createMediaControlTool();
