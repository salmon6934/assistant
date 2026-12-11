const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (typeof window !== 'undefined' && window.location?.protocol === 'file:'
    ? window.assistantDesktop?.backendUrl || 'http://localhost:3001'
    : '');

export function getTtsStreamUrl({ text, voice = '', rate = 1, volume = 100 }) {
  const params = new URLSearchParams({
    text: String(text || ''),
    voice: String(voice || ''),
    rate: String(rate ?? 1),
    volume: String(volume ?? 100),
  });
  return `${API_BASE_URL}/api/voice/tts?${params.toString()}`;
}

export async function sendChatMessage({ message, conversationId, userName, signal }) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(userName ? { 'x-user-name': userName } : {}),
      },
      body: JSON.stringify({ message, conversationId, userName }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      'Unable to reach the assistant backend. Please check that the backend server is running.'
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const serverMessage =
      data?.error?.message || `Request failed with status ${response.status}.`;
    throw new Error(serverMessage);
  }

  return data;
}

export async function fetchConversations({ limit = 30, channel = null } = {}) {
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    if (channel === 'chat' || channel === 'voice') {
      params.set('channel', channel);
    }
    const res = await fetch(`${API_BASE_URL}/api/chat/conversations?${params.toString()}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.conversations) ? data.conversations : [];
  } catch {
    return [];
  }
}

export async function fetchConversationHistory(conversationId) {
  if (!conversationId) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/chat/${encodeURIComponent(conversationId)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchTasks({ status = 'all', limit = 50 } = {}) {
  const params = new URLSearchParams({ status, limit: String(limit) });
  const res = await fetch(`${API_BASE_URL}/api/tasks?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to load reminders.');
  return Array.isArray(data?.tasks) ? data.tasks : [];
}

export async function createTask({ title, description = '', dueAt = null }) {
  const res = await fetch(`${API_BASE_URL}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, description, dueAt }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to create reminder.');
  return data;
}

export async function completeTask(id) {
  const res = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}/complete`, {
    method: 'PATCH',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to complete reminder.');
  return data;
}

export async function resetConversation(conversationId) {
  if (!conversationId) return;
  try {
    await fetch(`${API_BASE_URL}/api/chat/reset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ conversationId }),
    });
  } catch {
    // Best-effort backend reset; local state still resets cleanly
  }
}

export async function fetchMemories() {
  const res = await fetch(`${API_BASE_URL}/api/memories`);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to load memories.');
  return data.memories || [];
}

export async function createMemory(payload) {
  const res = await fetch(`${API_BASE_URL}/api/memories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to save memory.');
  return data;
}

export async function updateMemory(id, payload) {
  const res = await fetch(`${API_BASE_URL}/api/memories/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to update memory.');
  return data;
}

export async function deleteMemory(id) {
  const res = await fetch(`${API_BASE_URL}/api/memories/${id}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to delete memory.');
  return data;
}

export async function transcribeAudio(audioBlob, { model } = {}) {
  let response;
  try {
    const query = model ? `?model=${encodeURIComponent(model)}` : '';
    response = await fetch(`${API_BASE_URL}/api/voice/transcribe${query}`, {
      method: 'POST',
      headers: {
        'Content-Type': audioBlob.type || 'audio/webm',
      },
      body: audioBlob,
    });
  } catch {
    throw new Error('Unable to reach the backend for speech transcription.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(data?.error?.message || `Transcription failed (${response.status}).`);
  }

  return data;
}

export async function converseVoice(audioBlob, { conversationId, userName, signal } = {}) {
  let response;
  try {
    const headers = {
      'Content-Type': audioBlob.type || 'audio/webm',
    };
    if (conversationId) {
      headers['x-conversation-id'] = conversationId;
    }
    if (userName) {
      headers['x-user-name'] = userName;
    }

    response = await fetch(`${API_BASE_URL}/api/voice/converse`, {
      method: 'POST',
      headers,
      body: audioBlob,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('Unable to reach the backend for the voice conversation pipeline.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(data?.error?.message || `Voice conversation failed (${response.status}).`);
  }

  return data;
}

export async function fetchTtsVoices() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/voice/tts/voices`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.voices) ? data.voices : [];
  } catch {
    return [];
  }
}

export async function clearAllConversations() {
  const res = await fetch(`${API_BASE_URL}/api/chat/conversations/all`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error('Failed to clear conversation history.');
  }
  return res.json();
}

export async function fetchAllowedApps() {
  const res = await fetch(`${API_BASE_URL}/api/apps`);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to load allowed apps.');
  return Array.isArray(data?.apps) ? data.apps : [];
}

export async function fetchInstalledApps() {
  const res = await fetch(`${API_BASE_URL}/api/apps/installed`);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to scan installed apps.');
  return Array.isArray(data?.apps) ? data.apps : [];
}

export async function addAllowedAppApi(payload) {
  const res = await fetch(`${API_BASE_URL}/api/apps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to add application.');
  return data.app;
}

export async function removeAllowedAppApi(key) {
  const res = await fetch(`${API_BASE_URL}/api/apps/${encodeURIComponent(key)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to remove application.');
  return data;
}

export async function fetchSpotifyStatus() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/spotify/status`);
    if (!res.ok) return { configured: false, connected: false };
    return await res.json();
  } catch {
    return { configured: false, connected: false };
  }
}

export function getSpotifyAuthUrl() {
  const base = API_BASE_URL || 'http://127.0.0.1:3001';
  return `${base.replace('localhost', '127.0.0.1')}/api/spotify/auth`;
}

export async function disconnectSpotifyApi() {
  const res = await fetch(`${API_BASE_URL}/api/spotify/disconnect`, { method: 'POST' });
  return res.json();
}

export async function fetchApiKeyStatus() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/settings/keys`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveApiKeys(payload) {
  const res = await fetch(`${API_BASE_URL}/api/settings/keys`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to save API keys.');
  return data;
}

export async function synthesizeSpeech({ text, voice, rate, volume, userName, signal }) {
  const response = await fetch(`${API_BASE_URL}/api/voice/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, rate, volume, userName }),
    signal,
  });

  if (!response.ok) {
    let errMsg = `Speech synthesis failed (${response.status}).`;
    try {
      const data = await response.json();
      if (data?.error?.message) errMsg = data.error.message;
    } catch {
      // Ignore JSON parse error
    }
    throw new Error(errMsg);
  }

  return response.blob();
}

export async function fetchVoiceStatus() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/voice/status`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function setupVoiceEngine() {
  const res = await fetch(`${API_BASE_URL}/api/voice/setup`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Voice engine setup failed.');
  }
  return data;
}

export async function fetchInterviewSessions(limit = 30) {
  const res = await fetch(`${API_BASE_URL}/api/interview/sessions?limit=${limit}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to load interview sessions.');
  return Array.isArray(data?.sessions) ? data.sessions : [];
}

export async function createInterviewSession(payload) {
  const res = await fetch(`${API_BASE_URL}/api/interview/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to start interview session.');
  return data;
}

export async function fetchInterviewSession(id) {
  const res = await fetch(`${API_BASE_URL}/api/interview/sessions/${encodeURIComponent(id)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to load interview session.');
  return data;
}

export async function submitInterviewAnswer(id, answer) {
  const res = await fetch(`${API_BASE_URL}/api/interview/sessions/${encodeURIComponent(id)}/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answer }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to submit interview answer.');
  return data;
}

export async function finishInterviewSession(id) {
  const res = await fetch(`${API_BASE_URL}/api/interview/sessions/${encodeURIComponent(id)}/finish`, {
    method: 'POST',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to finish interview session.');
  return data;
}

export async function deleteInterviewSession(id) {
  const res = await fetch(`${API_BASE_URL}/api/interview/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to delete interview session.');
  return data;
}

export async function parseInterviewResumeFile(file) {
  const res = await fetch(`${API_BASE_URL}/api/interview/parse-resume`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to read resume file.');
  return String(data?.text || '');
}
