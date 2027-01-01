import {
  escapeHtml, formatDuration, getArchive, clearArchive, downloadFile,
  sessionsToCSV, sessionsToJSON, sessionToRows, rowsToCSV, safeFilePart,
} from './store.js?v=20270101b';

const $ = (id) => document.getElementById(id);

let localSessions = [];
let importedSessions = [];

function mergedSessions() {
  const map = new Map();
  for (const s of localSessions) map.set(s.session_id, s);
  for (const s of importedSessions) if (!map.has(s.session_id)) map.set(s.session_id, s);
  return [...map.values()];
}

function shortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    return d.toLocaleString('es', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function uploadPill(session) {
  const state = session.upload && session.upload.state;
  if (state === 'ok') return '<span class="pill ok">Enviada</span>';
  if (state === 'error') return '<span class="pill err">Error</span>';
  if (state === 'pending') return '<span class="pill">Pendiente</span>';
  return '<span class="pill off">Local</span>';
}

function setStatus(message, kind = 'info') {
  const el = $('status');
  el.textContent = message || '';
  el.className = `notice ${kind}`;
  el.hidden = !message;
}

function render() {
  const sessions = mergedSessions();
  const sorted = [...sessions].sort((a, b) => {
    const ta = new Date(b.completed_at || b.started_at || 0).getTime();
    const tb = new Date(a.completed_at || a.started_at || 0).getTime();
    return ta - tb;
  });

  const totalResponses = sessions.reduce((acc, s) => acc + (Array.isArray(s.responses) ? s.responses.length : 0), 0);
  const sent = sessions.filter((s) => s.upload && s.upload.state === 'ok').length;
  $('stats').innerHTML = `
    <div class="stat"><strong>${localSessions.length}</strong>En este navegador</div>
    <div class="stat"><strong>${importedSessions.length}</strong>Importadas</div>
    <div class="stat"><strong>${totalResponses}</strong>Respuestas (tweets)</div>
    <div class="stat"><strong>${sent}</strong>Enviadas al servidor</div>`;

  const tbody = $('session-rows');
  $('empty-list').hidden = sorted.length > 0;

  tbody.innerHTML = sorted.map((s) => {
    const p = s.participant || {};
    const responses = Array.isArray(s.responses) ? s.responses.length : 0;
    const local = localSessions.some((x) => x.session_id === s.session_id);
    return `
      <tr>
        <td class="num">${escapeHtml(shortDate(s.started_at))}</td>
        <td><code>${escapeHtml(String(s.session_id).slice(0, 8).toUpperCase())}</code>${local ? '' : ' <span class="pill">imp.</span>'}</td>
        <td>${escapeHtml(p.name || '—')}</td>
        <td>${escapeHtml(p.country || '—')}</td>
        <td class="num">${escapeHtml(p.age ?? '—')}</td>
        <td class="num">${responses}</td>
        <td class="num">${escapeHtml(formatDuration(s.timing && s.timing.total_ms))}</td>
        <td>${uploadPill(s)}</td>
        <td>
          <div class="cell-actions">
            <button class="btn ghost small-btn" type="button" data-action="json" data-id="${escapeHtml(s.session_id)}">JSON</button>
            <button class="btn ghost small-btn" type="button" data-action="csv" data-id="${escapeHtml(s.session_id)}">CSV</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function stamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

function sessionById(id) {
  return mergedSessions().find((s) => s.session_id === id);
}

function importText(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : Array.isArray(data.sessions) ? data.sessions : [data];
  let added = 0;
  for (const s of list) {
    if (!s || typeof s !== 'object' || !s.session_id || !Array.isArray(s.responses)) {
      throw new Error('El archivo no tiene el formato de sesión esperado');
    }
    const idx = importedSessions.findIndex((x) => x.session_id === s.session_id);
    if (idx >= 0) importedSessions[idx] = s;
    else importedSessions.push(s);
    added += 1;
  }
  return added;
}

function bindEvents() {
  $('download-json').addEventListener('click', () => {
    const sessions = mergedSessions();
    if (sessions.length === 0) { setStatus('No hay sesiones para descargar.', 'warn'); return; }
    downloadFile(`sesiones_percepcion_${stamp()}.json`, sessionsToJSON(sessions), 'application/json');
    setStatus(`Descargadas ${sessions.length} sesiones en JSON.`, 'ok');
  });

  $('download-csv').addEventListener('click', () => {
    const sessions = mergedSessions();
    if (sessions.length === 0) { setStatus('No hay sesiones para descargar.', 'warn'); return; }
    downloadFile(`respuestas_percepcion_${stamp()}.csv`, sessionsToCSV(sessions), 'text/csv;charset=utf-8');
    setStatus(`Descargado CSV con ${sessions.reduce((acc, s) => acc + (s.responses || []).length, 0)} filas (una por respuesta).`, 'ok');
  });

  $('import-files').addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    if (files.length === 0) return;
    let total = 0;
    const errors = [];
    for (const file of files) {
      try {
        total += importText(await file.text());
      } catch (err) {
        errors.push(`${file.name}: ${err.message}`);
      }
    }
    render();
    if (errors.length > 0) {
      setStatus(`Importadas ${total} sesiones. No se pudieron leer: ${errors.join('; ')}`, total > 0 ? 'warn' : 'error');
    } else {
      setStatus(`Importadas ${total} sesiones desde ${files.length} archivo(s).`, 'ok');
    }
    e.target.value = '';
  });

  $('clear-archive').addEventListener('click', () => {
    if (localSessions.length === 0 && importedSessions.length === 0) {
      setStatus('No hay nada para vaciar.', 'info');
      return;
    }
    if (!confirm('¿Vaciar el archivo local y la lista importada? Descargá antes el CSV/JSON si todavía no lo hiciste.')) return;
    clearArchive();
    localSessions = [];
    importedSessions = [];
    render();
    setStatus('Archivo local vaciado.', 'info');
  });

  $('session-rows').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const s = sessionById(btn.dataset.id);
    if (!s) return;
    if (btn.dataset.action === 'json') {
      downloadFile(`sesion_${safeFilePart(s.session_id)}.json`, JSON.stringify(s, null, 2) + '\n', 'application/json');
    } else if (btn.dataset.action === 'csv') {
      downloadFile(`sesion_${safeFilePart(s.session_id)}.csv`, rowsToCSV(sessionToRows(s)), 'text/csv;charset=utf-8');
    }
  });
}

function init() {
  localSessions = getArchive().filter((s) => s && s.session_id);
  bindEvents();
  render();
}

init();
