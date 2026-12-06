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
