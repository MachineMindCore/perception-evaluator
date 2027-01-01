/**
 * Perception Evaluator · receptor de sesiones (Google Apps Script)
 *
 * Recibe un POST con el JSON de una sesión desde la app de GitHub Pages y:
 *   1. Guarda el JSON crudo como archivo en una carpeta de Google Drive.
 *   2. Agrega una fila por sesión en la hoja «sesiones».
 *   3. Agrega una fila por tweet respondido en la hoja «respuestas».
 *
 * La escritura es idempotente por session_id: si la app reintenta el envío,
 * no se duplican filas.
 *
 * Instalación: ver apps-script/README.md
 */

const CONFIG = {
  // Carpeta de Drive donde se guardan los JSON (se crea si no existe)
  FOLDER_NAME: 'perception-evaluator-data',
  // Opcional: ID de una carpeta existente. Si está, ignora FOLDER_NAME.
  FOLDER_ID: '',
  // Opcional: ID de la hoja de cálculo. Si está vacío, usa la hoja vinculada al script.
  SHEET_ID: '',
  SESSIONS_SHEET: 'sesiones',
  RESPONSES_SHEET: 'respuestas',
  // Opcional: si definís un secreto acá, la app debe enviar el mismo valor en storage.secret
  SHARED_SECRET: '',
};

const SESSION_HEADERS = [
  'session_id', 'received_at', 'schema_version', 'started_at', 'completed_at',
  'consent_accepted', 'consent_accepted_at', 'name', 'country', 'age',
  'device_language', 'timezone', 'timezone_offset_min', 'viewport',
  'assignment_seed', 'pool_size', 'tweets_per_session', 'tweet_ids',
  'practice_read_ms', 'practice_hidden_ms', 'test_ms', 'total_ms', 'n_responses',
];

const RESPONSE_HEADERS = [
  'session_id', 'position', 'tweet_id', 'shown_at', 'read_done_at', 'read_ms', 'hidden_ms',
  'answer_done_at', 'answer_ms', 'sentiment', 'agreement', 'perceived_duration_s', 'received_at',
];

/** GET → comprobación rápida de que el Web App está publicado. */
function doGet() {
  return jsonOut_({ ok: true, service: 'perception-evaluator', time: new Date().toISOString() });
}

/** POST → recibe y persiste una sesión. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const payload = parsePayload_(e);
    validatePayload_(payload);
    validateSecret_(payload);

    const ss = getSpreadsheet_();
    const sessions = getOrCreateSheet_(ss, CONFIG.SESSIONS_SHEET, SESSION_HEADERS);
    const responses = getOrCreateSheet_(ss, CONFIG.RESPONSES_SHEET, RESPONSE_HEADERS);

    if (findSessionRow_(sessions, payload.session_id) > 0) {
      return jsonOut_({ ok: true, duplicate: true, session_id: payload.session_id });
    }

    const receivedAt = new Date().toISOString();

    // 1) JSON crudo en Drive
    saveJsonToDrive_(payload);

    // 2) Fila de sesión
    const sessionRow = buildSessionRow_(payload, receivedAt);
    sessions.appendRow(sessionRow.map(safeCell_));

    // 3) Filas de respuestas
    const rows = buildResponseRows_(payload, receivedAt);
    if (rows.length > 0) {
      const startRow = responses.getLastRow() + 1;
      responses.getRange(startRow, 1, rows.length, RESPONSE_HEADERS.length)
        .setValues(rows.map(function (r) { return r.map(safeCell_); }));
    }

    return jsonOut_({ ok: true, session_id: payload.session_id, responses: rows.length });
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) { /* sin lock */ }
  }
}

// ---------- Validación ----------

function parsePayload_(e) {
  if (!e) throw new Error('Solicitud vacía');
  let raw = null;
  if (e.postData && e.postData.contents) raw = e.postData.contents;
  else if (e.parameter && e.parameter.payload) raw = e.parameter.payload;
  if (!raw) throw new Error('No se recibieron datos');
  let data;
  try { data = JSON.parse(raw); } catch (ignore) { throw new Error('JSON inválido'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('El cuerpo debe ser un objeto JSON');
  return data;
}

function validatePayload_(p) {
  if (!p.session_id || typeof p.session_id !== 'string' || p.session_id.length > 100) {
    throw new Error('session_id inválido');
  }
  if (p.responses !== undefined && !Array.isArray(p.responses)) {
    throw new Error('responses debe ser una lista');
  }
  if (Array.isArray(p.responses) && p.responses.length > 200) {
    throw new Error('Demasiadas respuestas en una sesión');
  }
}

function validateSecret_(p) {
  if (CONFIG.SHARED_SECRET && String(p.secret || '') !== CONFIG.SHARED_SECRET) {
    throw new Error('No autorizado');
  }
}

// ---------- Hoja de cálculo ----------

function getSpreadsheet_() {
  if (CONFIG.SHEET_ID) return SpreadsheetApp.openById(CONFIG.SHEET_ID);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('No hay hoja de cálculo activa. Vinculá el script a una hoja de cálculo o configurá SHEET_ID.');
  }
  return ss;
}

function getOrCreateSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function findSessionRow_(sheet, sessionId) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const values = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]) === String(sessionId)) return i + 2;
  }
  return -1;
}

/** Evita que Sheets interprete como fórmula un texto que empieza con = + - @ */
function safeCell_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    if (value === '') return '';
    return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  }
  return value;
}

// ---------- Drive ----------

function getFolder_() {
  if (CONFIG.FOLDER_ID) return DriveApp.getFolderById(CONFIG.FOLDER_ID);
  const it = DriveApp.getFoldersByName(CONFIG.FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(CONFIG.FOLDER_NAME);
}

function saveJsonToDrive_(payload) {
  const folder = getFolder_();
  const name = 'sesion_' + payload.session_id + '.json';
  if (folder.getFilesByName(name).hasNext()) return;
  folder.createFile(name, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);
}

// ---------- Filas ----------

function buildSessionRow_(p, receivedAt) {
  const c = p.consent || {};
  const d = p.device || {};
  const a = p.assignment || {};
  const t = p.timing || {};
  const pr = p.practice || {};
  const participant = p.participant || {};
  return [
    p.session_id, receivedAt, p.schema_version || '', p.started_at || '', p.completed_at || '',
    c.accepted === true, c.accepted_at || '', participant.name || '', participant.country || '', participant.age,
    d.language || '', d.timezone || '', d.timezone_offset_min, d.viewport || '',
    a.seed, a.pool_size, a.tweets_per_session, Array.isArray(a.tweet_ids) ? a.tweet_ids.join('|') : '',
    pr.read_ms, pr.hidden_ms, t.test_ms, t.total_ms, Array.isArray(p.responses) ? p.responses.length : 0,
  ];
}

function buildResponseRows_(p, receivedAt) {
  const list = Array.isArray(p.responses) ? p.responses : [];
  return list.map(function (r) {
    return [
      p.session_id, r.position, r.tweet_id, r.shown_at || '', r.read_done_at || '', r.read_ms, r.hidden_ms,
      r.answer_done_at || '', r.answer_ms, r.sentiment, r.agreement, r.perceived_duration_s, receivedAt,
    ];
  });
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
