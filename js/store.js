// Utilidades de almacenamiento local, exportación y formato.

const SESSION_KEY = 'pe.session.v1';
const ARCHIVE_KEY = 'pe.archive.v1';

export function uuid() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '—';
  const s = Number(ms) / 1000;
  if (s < 60) return `${s.toFixed(1).replace('.', ',')} s`;
  const min = Math.floor(s / 60);
  const rest = Math.round(s % 60);
  return `${min} min ${rest} s`;
}

// ---------- Sesión activa ----------

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return true;
  } catch (err) {
    console.warn('No se pudo guardar la sesión en localStorage:', err);
    return false;
  }
}

export function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* sin soporte */ }
}

// ---------- Archivo local de sesiones completadas (modo laboratorio) ----------

export function getArchive() {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function archiveSession(session, limit = 1000) {
  try {
    const list = getArchive();
    const idx = list.findIndex((s) => s && s.session_id === session.session_id);
    if (idx >= 0) list[idx] = session;
    else list.push(session);
    while (list.length > limit) list.shift();
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(list));
    return true;
  } catch (err) {
    console.warn('No se pudo guardar en el archivo local:', err);
    return false;
  }
}

export function clearArchive() {
  try { localStorage.removeItem(ARCHIVE_KEY); } catch { /* sin soporte */ }
}

// ---------- Exportación JSON / CSV ----------

export function downloadFile(filename, content, mime = 'application/octet-stream') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function sessionToRows(session) {
  const p = session.participant || {};
  const d = session.device || {};
  const a = session.assignment || {};
  const t = session.timing || {};
  const up = session.upload || {};
  const base = {
    session_id: session.session_id,
    started_at: session.started_at || '',
    completed_at: session.completed_at || '',
    name: p.name || '',
    country: p.country || '',
    age: p.age ?? '',
    device_language: d.language || '',
    timezone: d.timezone || '',
    viewport: d.viewport || '',
    assignment_seed: a.seed ?? '',
    pool_size: a.pool_size ?? '',
    total_ms: t.total_ms ?? '',
    test_ms: t.test_ms ?? '',
    upload_status: up.state || '',
    upload_error: up.error || '',
  };
  const responses = Array.isArray(session.responses) ? session.responses : [];
  if (responses.length === 0) {
    return [{
      ...base,
      position: '', tweet_id: '', shown_at: '', read_done_at: '', read_ms: '',
      hidden_ms: '', answer_done_at: '', answer_ms: '', sentiment: '',
      agreement: '', perceived_duration_s: '',
    }];
  }
  return responses.map((r) => ({
    ...base,
    position: r.position ?? '',
    tweet_id: r.tweet_id ?? '',
    shown_at: r.shown_at || '',
    read_ms: r.read_ms ?? '',
    hidden_ms: r.hidden_ms ?? '',
    read_done_at: r.read_done_at || '',
    answer_ms: r.answer_ms ?? '',
    answer_done_at: r.answer_done_at || '',
    sentiment: r.sentiment ?? '',
    agreement: r.agreement ?? '',
    perceived_duration_s: r.perceived_duration_s ?? '',
  }));
}

export function rowsToCSV(rows) {
  if (!rows || rows.length === 0) return '';
  const headers = [];
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!headers.includes(key)) headers.push(key);
    }
  }
  const cell = (value) => {
    if (value === null || value === undefined) return '';
    const s = String(value);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(cell).join(',')];
  for (const row of rows) lines.push(headers.map((h) => cell(row[h])).join(','));
  // BOM para que Excel reconozca UTF-8 (tildes y ñ)
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function sessionsToCSV(sessions) {
  return rowsToCSV(sessions.flatMap((s) => sessionToRows(s)));
}

export function sessionsToJSON(sessions) {
  return JSON.stringify(
    { schema_version: 1, exported_at: new Date().toISOString(), sessions },
    null,
    2,
  ) + '\n';
}

export function safeFilePart(value) {
  return String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'sesion';
}
