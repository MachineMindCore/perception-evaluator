import { CONFIG } from './config.js';
import { COUNTRIES } from './countries.js';
import {
  uuid, escapeHtml, formatDuration,
  loadSession, saveSession, clearSession, archiveSession,
  sessionToRows, rowsToCSV, downloadFile, safeFilePart,
} from './store.js';

const app = document.getElementById('app');
const TOTAL = CONFIG.tweetsPerSession ?? 10;

let session = null;
let pool = null;
let poolError = null;

const ui = {
  view: 'welcome',
  isPractice: false,
  index: 0,
  round: null,
  timer: null,
  uploading: false,
};

const SENTIMENT_LABELS = {
  '-3': 'Muy negativo',
  '-2': 'Bastante negativo',
  '-1': 'Algo negativo',
  '0': 'Neutral',
  '1': 'Algo positivo',
  '2': 'Bastante positivo',
  '3': 'Muy positivo',
};

const AGREEMENT_LABELS = {
  1: 'Muy en desacuerdo',
  2: 'En desacuerdo',
  3: 'Ni de acuerdo ni en desacuerdo',
  4: 'De acuerdo',
  5: 'Muy de acuerdo',
};

// ---------- Helpers generales ----------

const nowIso = () => new Date().toISOString();

function tweetsLabel(n) {
  return `${n} ${n === 1 ? 'tweet' : 'tweets'}`;
}

function collectDevice() {
  let timezone = '';
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* noop */ }
  return {
    user_agent: navigator.userAgent,
    language: navigator.language || '',
    timezone,
    timezone_offset_min: -new Date().getTimezoneOffset(),
    viewport: `${window.innerWidth}x${window.innerHeight}`,
  };
}

function newSession() {
  const now = nowIso();
  return {
    schema_version: 1,
    session_id: uuid(),
    status: 'in_progress',
    created_at: now,
    started_at: now,
    consent: { accepted: false, accepted_at: null },
    participant: null,
    device: collectDevice(),
    assignment: null,
    practice: null,
    practice_done: false,
    responses: [],
    timing: { test_started_at: null, test_finished_at: null, test_ms: null, total_ms: null },
    upload: { state: 'skipped' },
  };
}

async function loadPool() {
  try {
    const res = await fetch(CONFIG.tweetsUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const tweets = (Array.isArray(data.tweets) ? data.tweets : [])
      .filter((t) => t && t.active !== false && t.id !== undefined && t.id !== null && String(t.id).trim() !== '' && t.text);
    if (tweets.length < TOTAL) {
      throw new Error(`El banco tiene ${tweetsLabel(tweets.length)} activos y se necesitan al menos ${tweetsLabel(TOTAL)}.`);
    }
    pool = {
      tweets,
      byId: new Map(tweets.map((t) => [String(t.id), t])),
    };
    poolError = null;
  } catch (err) {
    pool = null;
    poolError = err && err.message ? err.message : String(err);
  }
}

// PRNG con semilla para que la asignación aleatoria sea reproducible
function randomSeed() {
  const arr = new Uint32Array(1);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(arr);
  else arr[0] = Math.floor(Math.random() * 0xffffffff);
  return arr[0] >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildAssignment() {
  const seed = randomSeed();
  const rng = mulberry32(seed);
  const ids = pool.tweets.map((t) => String(t.id));
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return {
    seed,
    pool_size: ids.length,
    tweets_per_session: TOTAL,
    tweet_ids: ids.slice(0, TOTAL),
  };
}

function formatTweetDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  try {
    return d.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function tweetCard(tweet) {
  const initial = (tweet.author_name || tweet.author_handle || '?').trim().charAt(0).toUpperCase() || '?';
  const date = formatTweetDate(tweet.created_at);
  const handle = tweet.author_handle ? `@${tweet.author_handle}` : '';
  const sub = [handle, date].filter(Boolean).join(' · ');
  return `
    <article class="tweet" aria-label="Tweet de ${escapeHtml(tweet.author_name || 'cuenta anónima')}">
      <div class="tweet-head">
        <div class="avatar" aria-hidden="true">${escapeHtml(initial)}</div>
        <div class="tweet-meta">
          <div class="tweet-author">${escapeHtml(tweet.author_name || 'Cuenta')}</div>
          ${sub ? `<div class="tweet-sub">${escapeHtml(sub)}</div>` : ''}
        </div>
      </div>
      <p class="tweet-text">${escapeHtml(tweet.text).replace(/\n/g, '<br>')}</p>
    </article>`;
}

function currentTweet() {
  if (ui.isPractice) return CONFIG.practice.tweet;
  if (!pool || !session || !session.assignment) return null;
  return pool.byId.get(String(session.assignment.tweet_ids[ui.index])) || null;
}

function showFormError(id, message) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

// ---------- Vistas ----------

function showWelcome() {
  ui.view = 'welcome';
  const s = CONFIG.study;
  const mail = escapeHtml(s.contactEmail);
  app.innerHTML = `
    <section class="card hero">
      <p class="eyebrow">Estudio de investigación</p>
      <h1>${escapeHtml(s.title)}</h1>
      <p class="lead">${escapeHtml(s.subtitle)}</p>
      <div class="prose">
        <p>${escapeHtml(s.description)}</p>
        <ul class="checklist">
          <li>Duración aproximada: <strong>${escapeHtml(String(s.estimatedMinutes))} minutos</strong>.</li>
          <li>Leerás <strong>${escapeHtml(tweetsLabel(TOTAL))}</strong>, uno por uno, y responderás preguntas breves sobre cada uno.</li>
          <li>Tu participación es <strong>voluntaria</strong> y podés abandonar en cualquier momento.</li>
          <li>Los datos se usan únicamente con fines de investigación y no se comparten con terceros.</li>
        </ul>
      </div>
      <label class="consent">
        <input type="checkbox" id="consent-check">
        <span>Acepto participar voluntariamente y que mis respuestas sean utilizadas con fines de investigación.</span>
      </label>
      <button id="start-btn" class="btn primary" type="button" disabled>Comenzar</button>
      <p class="muted small">¿Preguntas? Escribinos a <a href="mailto:${mail}">${mail}</a>.</p>
    </section>`;

  const check = document.getElementById('consent-check');
  const btn = document.getElementById('start-btn');
  check.addEventListener('change', () => { btn.disabled = !check.checked; });
  btn.addEventListener('click', () => {
    if (!check.checked) return;
    if (!session || session.status === 'completed') session = newSession();
    const t = nowIso();
    session.consent = { accepted: true, accepted_at: t };
    if (!session.started_at) session.started_at = t;
    saveSession(session);
    showDemographics();
  });
}

function showDemographics() {
  ui.view = 'demographics';
  if (!session) session = newSession();
  const p = session.participant || {};
  const { minAge, maxAge } = CONFIG.demographics;
  const options = [
    `<option value="" disabled ${p.country ? '' : 'selected'}>Seleccioná tu país</option>`,
    ...COUNTRIES.map((c) => `<option value="${escapeHtml(c)}" ${p.country === c ? 'selected' : ''}>${escapeHtml(c)}</option>`),
  ].join('');

  app.innerHTML = `
    <section class="card">
      <p class="eyebrow">Paso 1 de 2</p>
      <h1>Tus datos</h1>
      <p class="muted">Ingresá la información tal como querés que quede registrada en el estudio.</p>
      <form id="demo-form" novalidate>
        <label class="field">
          <span>Nombre</span>
          <input id="name" name="name" type="text" maxlength="80" autocomplete="name" required
                 value="${escapeHtml(p.name || '')}" placeholder="Nombre y apellido">
        </label>
        <label class="field">
          <span>País</span>
          <select id="country" name="country" required>${options}</select>
        </label>
        <label class="field">
          <span>Edad</span>
          <input id="age" name="age" type="number" inputmode="numeric" min="${minAge}" max="${maxAge}" step="1" required
                 value="${p.age !== undefined && p.age !== null ? escapeHtml(String(p.age)) : ''}" placeholder="Entre ${minAge} y ${maxAge} años">
        </label>
        <p class="form-error" id="form-error" role="alert" hidden></p>
        <button class="btn primary" type="submit">Continuar</button>
      </form>
    </section>`;

  const form = document.getElementById('demo-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    const country = document.getElementById('country').value;
    const ageRaw = document.getElementById('age').value.trim();
    const age = Number(ageRaw);

    if (!name) return showFormError('form-error', 'Por favor ingresá tu nombre.');
    if (!country) return showFormError('form-error', 'Por favor seleccioná tu país.');
    if (!ageRaw || !Number.isInteger(age) || age < minAge || age > maxAge) {
      return showFormError('form-error', `Por favor ingresá una edad válida entre ${minAge} y ${maxAge} años.`);
    }
    showFormError('form-error', '');
    session.participant = { name, country, age };
    saveSession(session);
    showInstructions();
  });
}

function showPoolError(message) {
  const detail = escapeHtml(message || poolError || 'No se pudo cargar el banco de tweets.');
  app.innerHTML = `
    <section class="card">
      <p class="eyebrow">Error</p>
      <h1>No se pudieron cargar los tweets</h1>
      <p class="lead">${detail}</p>
      <p class="muted">Revisá tu conexión e intentá de nuevo. Si el problema continúa, avisá al equipo del estudio.</p>
      <button id="retry-pool" class="btn primary" type="button">Reintentar</button>
    </section>`;
  document.getElementById('retry-pool').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Reintentando…';
    await loadPool();
    if (pool) location.reload();
    else showPoolError();
  });
}

function showInstructions() {
  if (!pool) { showPoolError(); return; }
  ui.view = 'instructions';
  if (!session.assignment) {
    session.assignment = buildAssignment();
    saveSession(session);
  }
  const hasPractice = !!(CONFIG.practice && CONFIG.practice.enabled);
  const practiceNote = hasPractice
    ? '<li>Antes de empezar vas a hacer <strong>un ejercicio de práctica</strong> que no se guarda.</li>'
    : '';
  app.innerHTML = `
    <section class="card">
      <p class="eyebrow">Paso 2 de 2</p>
      <h1>Instrucciones</h1>
      <ol class="instructions">
        <li>Vas a ver <strong>${escapeHtml(tweetsLabel(TOTAL))}</strong>, de a uno por vez y en orden aleatorio.</li>
        <li>Leé cada tweet con atención y a tu ritmo. Cuando termines, presioná <strong>«Ya lo leí»</strong>.</li>
        <li>Recién entonces aparecerán las preguntas: qué sentimiento transmite el tweet y qué tan de acuerdo estás con su afirmación.</li>
        <li>No hay respuestas correctas o incorrectas. Respondé con sinceridad y sin volver atrás.</li>
        ${practiceNote}
      </ol>
      <p class="hint">Consejo: evitá cambiar de pestaña o interrumpir la lectura; el tiempo que tardes en leer cada tweet se registra de forma automática.</p>
      <button id="begin-btn" class="btn primary" type="button">${hasPractice ? 'Empezar con la práctica' : 'Empezar'}</button>
    </section>`;

  document.getElementById('begin-btn').addEventListener('click', () => {
    if (hasPractice && !session.practice_done) {
      ui.isPractice = true;
      ui.round = null;
      startRead();
    } else {
      ui.isPractice = false;
      ui.index = session.responses.length;
      ui.round = null;
      startRead();
    }
  });
}

// Cronómetro que cuenta solo el tiempo con la pestaña visible
function createReadTimer() {
  let activeMs = 0;
  let hiddenMs = 0;
  let activeStart = document.hidden ? null : performance.now();
  let hiddenAt = document.hidden ? performance.now() : null;

  function onChange() {
    const now = performance.now();
    if (document.hidden) {
      if (hiddenAt === null) {
        if (activeStart !== null) activeMs += now - activeStart;
        activeStart = null;
        hiddenAt = now;
      }
    } else if (hiddenAt !== null) {
      hiddenMs += now - hiddenAt;
      hiddenAt = null;
      activeStart = now;
    }
  }

  document.addEventListener('visibilitychange', onChange);

  return {
    stop() {
      const now = performance.now();
      if (hiddenAt !== null) hiddenMs += now - hiddenAt;
      else if (activeStart !== null) activeMs += now - activeStart;
      activeStart = null;
      hiddenAt = null;
      document.removeEventListener('visibilitychange', onChange);
      return {
        read_ms: Math.max(0, Math.round(activeMs)),
        hidden_ms: Math.max(0, Math.round(hiddenMs)),
      };
    },
  };
}

function stopTimer() {
  if (ui.timer) {
    const timing = ui.timer.stop();
    ui.timer = null;
    return timing;
  }
  return null;
}

function startRead() {
  if (!ui.isPractice && !pool) { showPoolError(); return; }
  ui.view = 'read';
  const tweet = currentTweet();
  if (!tweet) { showPoolError('No se encontró el tweet asignado. Recargá la página o avisá al equipo del estudio.'); return; }

  const isPractice = ui.isPractice;
  const total = session.assignment ? session.assignment.tweet_ids.length : TOTAL;

  if (!isPractice && ui.index === 0 && !session.timing.test_started_at) {
    session.timing.test_started_at = nowIso();
    saveSession(session);
  }

  const top = isPractice
    ? '<div class="test-top"><span class="eyebrow">Práctica</span><span class="badge">No se guarda</span></div>'
    : `<div class="test-top"><span class="eyebrow">Lectura</span><span class="progress-label">Tweet ${ui.index + 1} de ${total}</span></div>
       <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${ui.index + 1}" aria-label="Progreso de la prueba">
         <div class="progress-fill" style="width:${Math.round(((ui.index + 1) / total) * 100)}%"></div>
       </div>`;

  app.innerHTML = `
    <section class="card test">
      ${top}
      ${tweetCard(tweet)}
      <p class="hint">${isPractice
        ? 'Cuando termines de leer, presioná «Ya lo leí». Después vas a responder las mismas preguntas que en la prueba real.'
        : 'Leé el tweet a tu ritmo. Cuando termines, presioná «Ya lo leí».'}</p>
      <button id="read-done-btn" class="btn primary wide" type="button">Ya lo leí</button>
    </section>`;

  const shownAt = nowIso();
  const shownPerf = performance.now();
  ui.timer = null;

  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (ui.view === 'read' && !ui.timer) ui.timer = createReadTimer();
  }));

  document.getElementById('read-done-btn').addEventListener('click', () => {
    let timing = stopTimer();
    if (!timing) {
      timing = { read_ms: Math.max(0, Math.round(performance.now() - shownPerf)), hidden_ms: 0 };
    }
    ui.round = { ...timing, shown_at: shownAt, read_done_at: nowIso() };
    showRate();
  });
}

function buildSentimentScale() {
  const { min, max } = CONFIG.scales.sentiment;
  const parts = [];
  for (let v = min; v <= max; v++) {
    const label = SENTIMENT_LABELS[String(v)] || (v === 0 ? 'Neutral' : v > 0 ? `+${v}` : String(v));
    const shown = v > 0 ? `+${v}` : String(v).replace('-', '−');
    parts.push(`
      <label class="scale-item">
        <input type="radio" name="sentiment" value="${v}" aria-label="${escapeHtml(label)}" required>
        <span aria-hidden="true">${shown}</span>
      </label>`);
  }
  return parts.join('');
}

function buildAgreementScale() {
  const { min, max } = CONFIG.scales.agreement;
  const parts = [];
  for (let v = min; v <= max; v++) {
    const label = AGREEMENT_LABELS[v] || String(v);
    parts.push(`
      <label class="scale-item">
        <input type="radio" name="agreement" value="${v}" aria-label="${escapeHtml(label)}" required>
        <span aria-hidden="true">${v}</span>
      </label>`);
  }
  return parts.join('');
}

function showRate() {
  ui.view = 'rate';
  const tweet = currentTweet();
  if (!tweet) { showPoolError(); return; }

  const isPractice = ui.isPractice;
  const total = session.assignment ? session.assignment.tweet_ids.length : TOTAL;
  const isLast = !isPractice && ui.index + 1 >= total;
  const perceived = CONFIG.scales.perceivedDuration || { enabled: false };
  const mail = escapeHtml(CONFIG.study.contactEmail);
  void mail;

  const top = isPractice
    ? '<div class="test-top"><span class="eyebrow">Práctica</span><span class="badge">No se guarda</span></div>'
    : `<div class="test-top"><span class="eyebrow">Valoración</span><span class="progress-label">Tweet ${ui.index + 1} de ${total}</span></div>
       <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${ui.index + 1}" aria-label="Progreso de la prueba">
         <div class="progress-fill" style="width:${Math.round(((ui.index + 1) / total) * 100)}%"></div>
       </div>`;

  app.innerHTML = `
    <section class="card test">
      ${top}
      ${tweetCard(tweet)}
      <form id="rate-form" novalidate>
        <fieldset class="question">
          <legend>¿Qué sentimiento transmite este tweet?</legend>
          <div class="scale-row">${buildSentimentScale()}</div>
          <div class="scale-legend" aria-hidden="true">
            <span>Muy negativo</span><span>Muy positivo</span>
          </div>
        </fieldset>

        <fieldset class="question">
          <legend>¿Qué tan de acuerdo estás con la afirmación del tweet?</legend>
          <div class="scale-row">${buildAgreementScale()}</div>
          <div class="scale-legend" aria-hidden="true">
            <span>Muy en desacuerdo</span><span>Muy de acuerdo</span>
          </div>
        </fieldset>

        ${perceived.enabled ? `
        <label class="field field-inline">
          <span>¿Cuánto creés que tardaste en leerlo? <em>(en segundos, opcional)</em></span>
          <input id="perceived" name="perceived" type="number" inputmode="decimal" min="0" step="0.1" placeholder="Ej.: 4">
        </label>` : ''}

        <p class="form-error" id="rate-error" role="alert" hidden></p>
        <button type="submit" class="btn primary wide">${isLast ? 'Finalizar' : 'Siguiente'}</button>
      </form>
      ${isPractice ? '<p class="hint center">La práctica no se guarda en los resultados.</p>' : ''}
    </section>`;

  const form = document.getElementById('rate-form');
  const answerStart = performance.now();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const sentimentRaw = fd.get('sentiment');
    const agreementRaw = fd.get('agreement');

    if (sentimentRaw === null || String(sentimentRaw) === '') {
      return showFormError('rate-error', 'Por favor indicá qué sentimiento transmite el tweet.');
    }
    if (agreementRaw === null || String(agreementRaw) === '') {
      return showFormError('rate-error', 'Por favor indicá tu nivel de acuerdo con la afirmación.');
    }

    const sentiment = Number(sentimentRaw);
    const agreement = Number(agreementRaw);
    const sRange = CONFIG.scales.sentiment;
    const aRange = CONFIG.scales.agreement;
    if (!Number.isFinite(sentiment) || sentiment < sRange.min || sentiment > sRange.max) {
      return showFormError('rate-error', 'La respuesta de sentimiento no es válida.');
    }
    if (!Number.isFinite(agreement) || agreement < aRange.min || agreement > aRange.max) {
      return showFormError('rate-error', 'La respuesta de acuerdo no es válida.');
    }

    let perceivedDuration = null;
    if (perceived.enabled) {
      const raw = String(fd.get('perceived') ?? '').trim().replace(',', '.');
      if (raw !== '') {
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) {
          return showFormError('rate-error', 'El tiempo estimado debe ser un número mayor o igual a 0.');
        }
        perceivedDuration = Math.round(value * 10) / 10;
      } else if (perceived.required) {
        return showFormError('rate-error', 'Por favor indicá cuánto creés que tardaste en leerlo.');
      }
    }

    showFormError('rate-error', '');
    const answerDoneAt = nowIso();
    const answerMs = Math.max(0, Math.round(performance.now() - answerStart));

    if (isPractice) {
      session.practice = {
        read_ms: ui.round.read_ms,
        hidden_ms: ui.round.hidden_ms,
        answer_ms: answerMs,
      };
      session.practice_done = true;
      saveSession(session);
      ui.isPractice = false;
      ui.index = 0;
      ui.round = null;
      startRead();
      return;
    }

    session.responses.push({
      tweet_id: String(tweet.id),
      position: ui.index + 1,
      shown_at: ui.round.shown_at,
      read_done_at: ui.round.read_done_at,
      read_ms: ui.round.read_ms,
      hidden_ms: ui.round.hidden_ms,
      answer_done_at: answerDoneAt,
      answer_ms: answerMs,
      sentiment,
      agreement,
      perceived_duration_s: perceivedDuration,
    });
    saveSession(session);

    ui.index += 1;
    ui.round = null;
    if (ui.index >= session.assignment.tweet_ids.length) finishTest();
    else startRead();
  });
}

function finishTest() {
  const now = nowIso();
  const timing = session.timing || {};
  const started = timing.test_started_at ? new Date(timing.test_started_at).getTime() : Date.now();
  timing.test_finished_at = now;
  timing.test_ms = Math.max(0, Date.now() - started);
  const sessionStart = session.started_at ? new Date(session.started_at).getTime() : Date.now();
  timing.total_ms = Math.max(0, Date.now() - sessionStart);
  session.timing = timing;
  session.completed_at = now;
  session.status = 'completed';
  session.upload = CONFIG.storage.endpointUrl
    ? { state: 'pending' }
    : { state: 'skipped' };
  saveSession(session);
  archiveSession(session, CONFIG.archiveLimit);
  ui.view = 'complete';
  ui.uploading = false;
  showComplete();
}

function showComplete() {
  ui.view = 'complete';
  const s = session;
  const mail = escapeHtml(CONFIG.study.contactEmail);
  const upload = s.upload || { state: 'skipped' };
  const answers = s.responses.length;
  const shortId = s.session_id.slice(0, 8).toUpperCase();

  let statusHtml = '';
  if (upload.state === 'pending') {
    statusHtml = '<div class="status pending"><span class="spinner" aria-hidden="true"></span> Enviando tus respuestas…</div>';
  } else if (upload.state === 'ok') {
    statusHtml = '<div class="status ok">✓ Respuestas registradas. ¡Muchas gracias por participar!</div>';
  } else if (upload.state === 'error') {
    statusHtml = `
      <div class="status error">
        No pudimos enviar tus respuestas automáticamente${upload.error ? ` (${escapeHtml(upload.error)})` : ''}.
        <strong>Descargá tu archivo</strong> y envialo a <a href="mailto:${mail}">${mail}</a>.
      </div>
      <button id="retry-upload" class="btn ghost" type="button">Reintentar envío</button>`;
  } else {
    statusHtml = `
      <div class="status info">
        <strong>Último paso:</strong> descargá tu respuesta y enviala a <a href="mailto:${mail}">${mail}</a>.
        Si estás en un equipo del estudio, tus respuestas ya quedaron guardadas en este navegador.
      </div>`;
  }

  app.innerHTML = `
    <section class="card complete">
      <div class="check" aria-hidden="true">✓</div>
      <h1>¡Listo!</h1>
      <p class="lead">Completaste la evaluación de ${escapeHtml(tweetsLabel(answers))}.</p>
      <dl class="summary">
        <div><dt>Tiempo total</dt><dd>${escapeHtml(formatDuration(s.timing && s.timing.total_ms))}</dd></div>
        <div><dt>Código de sesión</dt><dd><code>${escapeHtml(shortId)}</code></dd></div>
      </dl>
      ${statusHtml}
      <div class="actions">
        <button id="download-json" class="btn primary" type="button">Descargar mi respuesta (JSON)</button>
        <button id="download-csv" class="btn ghost" type="button">Descargar CSV</button>
        <button id="new-session" class="btn ghost" type="button">Finalizar y cerrar sesión</button>
      </div>
      <p class="muted small center">También podés descargar una copia más tarde con el código de sesión desde este equipo.</p>
    </section>`;

  document.getElementById('download-json').addEventListener('click', () => {
    downloadFile(
      `sesion_${safeFilePart(s.session_id)}.json`,
      JSON.stringify(s, null, 2) + '\n',
      'application/json',
    );
  });
  document.getElementById('download-csv').addEventListener('click', () => {
    downloadFile(
      `sesion_${safeFilePart(s.session_id)}.csv`,
      rowsToCSV(sessionToRows(s)),
      'text/csv;charset=utf-8',
    );
  });
  document.getElementById('new-session').addEventListener('click', () => {
    clearSession();
    session = newSession();
    saveSession(session);
    ui.isPractice = false;
    ui.index = 0;
    ui.round = null;
    ui.uploading = false;
    showWelcome();
  });
  const retry = document.getElementById('retry-upload');
  if (retry) {
    retry.addEventListener('click', () => {
      s.upload = { state: 'pending' };
      saveSession(s);
      ui.uploading = false;
      showComplete();
    });
  }
  if (upload.state === 'pending') uploadPending();
}

async function sendToEndpoint(s) {
  const url = CONFIG.storage.endpointUrl;
  if (!url) return { ok: false, error: 'sin endpoint configurado' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const payload = { ...s, secret: CONFIG.storage.secret || '' };
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* respuesta no JSON */ }
    if (data && data.ok) return { ok: true };
    if (data && data.error) return { ok: false, error: String(data.error) };
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: false, error: 'respuesta inesperada del servidor' };
  } catch (err) {
    const msg = err && err.name === 'AbortError'
      ? 'tiempo de espera agotado'
      : (err && err.message) || 'error de red';
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}

async function uploadPending() {
  if (ui.uploading || !session) return;
  ui.uploading = true;
  const current = session;
  const result = await sendToEndpoint(current);
  ui.uploading = false;
  if (session !== current) return;
  current.upload = result.ok
    ? { state: 'ok', at: nowIso() }
    : { state: 'error', error: result.error, attempted_at: nowIso() };
  saveSession(current);
  archiveSession(current, CONFIG.archiveLimit);
  if (ui.view === 'complete') showComplete();
}

// ---------- Arranque ----------

async function boot() {
  session = loadSession();
  await loadPool();

  if (session && session.status === 'completed') {
    showComplete();
    return;
  }
  if (!session) {
    session = newSession();
    saveSession(session);
    showWelcome();
    return;
  }
  if (!session.consent || !session.consent.accepted) {
    showWelcome();
    return;
  }
  if (!session.participant) {
    showDemographics();
    return;
  }
  if (!session.assignment) {
    showInstructions();
    return;
  }
  if (CONFIG.practice && CONFIG.practice.enabled && !session.practice_done) {
    ui.isPractice = true;
    startRead();
    return;
  }
  ui.isPractice = false;
  ui.index = session.responses.length;
  if (ui.index >= session.assignment.tweet_ids.length) {
    finishTest();
    return;
  }
  startRead();
}

boot();
