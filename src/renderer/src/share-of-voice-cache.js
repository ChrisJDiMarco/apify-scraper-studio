const STORAGE_KEY = 'golden-thread.share-of-voice.v1';
const REPORTS_KEY = 'golden-thread.share-of-voice-reports.v1';
export const MARKET_STORAGE_KEY = 'gt.market.v2';
const MAX_REPORTS = 6;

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
    const safe = data?.defaultReport?.data ? { ...data, defaultReport: { ...data.defaultReport, data: { ...data.defaultReport.data, publicationMarkers: [] } } } : data;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ key, data: safe }));
  } catch { /* The live result is still available in memory. */ }
}

export function forgetShareOfVoice() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(REPORTS_KEY);
    sessionStorage.removeItem(MARKET_STORAGE_KEY);
    sessionStorage.removeItem('gt.market.v1');
  } catch { /* Storage may be disabled. */ }
}

export function restoreShareOfVoiceReport(key) {
  try {
    const reports = JSON.parse(sessionStorage.getItem(REPORTS_KEY) || '[]');
    const data = reports.find((report) => report.key === key)?.data;
    if (data?.settings?.enabled && Array.isArray(data.series) && Array.isArray(data.settings.brands)) return data;
  } catch { /* Storage may be disabled or unreadable. */ }
  return null;
}

export function rememberShareOfVoiceReport(key, data) {
  try {
    const reports = JSON.parse(sessionStorage.getItem(REPORTS_KEY) || '[]');
    // Evidence is authorization-sensitive and is loaded from the server when the report opens.
    const { enabled, source, changedAt, terms, brands } = data.settings;
    const settings = { enabled, source, changedAt, terms, brands: brands.map(({ name }) => ({ name })) };
    const entry = { key, data: { ...data, posts: [], publicationMarkers: [], settings } };
    const next = [entry, ...reports.filter((report) => report.key !== key)].slice(0, MAX_REPORTS);
    sessionStorage.setItem(REPORTS_KEY, JSON.stringify(next));
  } catch { /* The live report stays available. */ }
}
