const STORAGE_KEY = 'golden-thread.share-of-voice.v1';

export function restoreShareOfVoice(key, end) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    const data = saved?.data;
    if (saved?.key === key && data?.end === end && /^\d{4}-\d{2}-\d{2}$/.test(data.start) && Number.isFinite(Date.parse(data.start)) && Array.isArray(data.rows)) {
      return data;
    }
  } catch { /* Reload still works when storage is blocked or unreadable. */ }
  return null;
}

export function rememberShareOfVoice(key, data) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ key, data }));
  } catch { /* The live result is still available in memory. */ }
}

export function forgetShareOfVoice() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* Storage may be disabled. */ }
}
