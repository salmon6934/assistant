const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export async function sendChatMessage({ message, conversationId, signal }) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message, conversationId }),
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

export async function transcribeAudio(audioBlob) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/api/voice/transcribe`, {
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

export async function converseVoice(audioBlob, { conversationId, signal } = {}) {
  let response;
  try {
    const headers = {
      'Content-Type': audioBlob.type || 'audio/webm',
    };
    if (conversationId) {
      headers['x-conversation-id'] = conversationId;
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
  const res = await fetch(`${API_BASE_URL}/api/voice/tts/voices`);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Failed to load TTS voices.');
  return data.voices || [];
}

export async function synthesizeSpeech({ text, voice, rate, volume, signal }) {
  const response = await fetch(`${API_BASE_URL}/api/voice/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, rate, volume }),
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
