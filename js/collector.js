import { escapeHtml, downloadFile } from './store.js?v=20270101b';
import { CONFIG } from './config.js?v=20270101b';

const DRAFT_KEY = 'pe.collector.v1';
const MIN_ACTIVE = Number(CONFIG.tweetsPerSession) || 1;

const $ = (id) => document.getElementById(id);

let tweets = [];
let editingIndex = null;

const BASELINE_SHORT = { negative: 'Neg', neutral: 'Neu', positive: 'Pos' };

function parseTweetUrl(value) {
  const m = String(value || '').trim().match(
    /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:twitter|x)\.com\/([A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d{5,25})/i,
  );
  return m ? { handle: m[1], id: m[2] } : null;
}

function normalizeTweet(raw) {
  return {
    id: String(raw.id ?? '').trim(),
    text: String(raw.text ?? '').trim(),
    author_name: String(raw.author_name ?? '').trim(),
    author_handle: String(raw.author_handle ?? raw.handle ?? '').trim().replace(/^@/, ''),
    created_at: String(raw.created_at ?? '').trim(),
    url: String(raw.url ?? '').trim(),
    lang: String(raw.lang ?? 'es').trim() || 'es',
    tags: Array.isArray(raw.tags)
      ? raw.tags.map((t) => String(t).trim()).filter(Boolean)
      : String(raw.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean),
    baseline_sentiment: ['negative', 'neutral', 'positive'].includes(raw.baseline_sentiment)
      ? raw.baseline_sentiment
      : null,
    demo: Boolean(raw.demo),
    active: raw.active !== false,
  };
}

function setStatus(message, kind = 'info') {
  const el = $('status');
  el.textContent = message || '';
  el.className = `notice ${kind}`;
  el.hidden = !message;
}

function persistDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(tweets));
  } catch (err) {
    console.warn('No se pudo guardar el borrador:', err);
  }
}

function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map(normalizeTweet).filter((t) => t.id) : null;
  } catch {
    return null;
  }
}

function exportObject() {
  return {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    tweets,
  };
}

function activeCount() {
  return tweets.filter((t) => t.active).length;
}

function renderWarnings() {
  const box = $('warnings');
  const warnings = [];
  const active = tweets.filter((t) => t.active);
  const demoActive = active.filter((t) => t.demo).length;
  const ids = new Set();
  const duplicates = new Set();
  for (const t of tweets) {
    if (ids.has(t.id)) duplicates.add(t.id);
    ids.add(t.id);
  }
  if (duplicates.size > 0) {
    warnings.push(`<p class="notice error">Hay IDs repetidos: ${escapeHtml([...duplicates].join(', '))}. Corregilos antes de exportar.</p>`);
  }
  if (active.length < MIN_ACTIVE) {
    const needed = MIN_ACTIVE === 1 ? '1 tweet activo' : `${MIN_ACTIVE} tweets activos`;
    warnings.push(`<p class="notice error">Para la prueba se necesita${MIN_ACTIVE === 1 ? '' : 'n'} al menos ${needed} y hay ${active.length}.</p>`);
  }
  if (demoActive > 0) {
    warnings.push(`<p class="notice warn">Hay ${demoActive} tweets marcados como <strong>demo</strong> entre los activos. Reemplazalos por tweets reales antes de aplicar el estudio.</p>`);
  }
  if (warnings.length === 0 && tweets.length > 0) {
    warnings.push(`<p class="notice ok">Banco listo para usar: ${active.length} tweets activos, sin duplicados ni demos activos.</p>`);
  }
  box.innerHTML = warnings.join('');
}

function renderStats() {
  const active = tweets.filter((t) => t.active);
  const demo = tweets.filter((t) => t.demo).length;
  $('stats').innerHTML = `
    <div class="stat"><strong>${tweets.length}</strong>Total</div>
    <div class="stat"><strong>${active.length}</strong>Activos</div>
    <div class="stat"><strong>${demo}</strong>Demo</div>
    <div class="stat"><strong>${new Set(active.map((t) => t.id)).size}/${MIN_ACTIVE}</strong>Activos / requeridos</div>`;
}

function renderTable() {
  const tbody = $('tweet-rows');
  $('empty-list').hidden = tweets.length > 0;
  tbody.innerHTML = tweets.map((t, i) => {
    const tags = t.tags.map((tag) => `<span class="pill">${escapeHtml(tag)}</span>`).join(' ');
    const state = [
      t.active ? '<span class="pill ok">Activo</span>' : '<span class="pill off">Inactivo</span>',
      t.demo ? '<span class="pill demo">Demo</span>' : '',
    ].filter(Boolean).join(' ');
    return `
      <tr>
        <td class="num">${i + 1}</td>
        <td><code>${escapeHtml(t.id)}</code></td>
        <td>
          <strong>${escapeHtml(t.author_name || '—')}</strong>
          ${t.author_handle ? `<br><span class="muted small">@${escapeHtml(t.author_handle)}</span>` : ''}
        </td>
        <td class="cell-clamp">${escapeHtml(t.text)}</td>
        <td>${tags || '<span class="muted">—</span>'}</td>
        <td>${t.baseline_sentiment ? (BASELINE_SHORT[t.baseline_sentiment] || '') : '<span class="muted">—</span>'}</td>
        <td>${state}</td>
        <td>
          <div class="cell-actions">
            <button class="btn ghost small-btn" type="button" data-action="edit" data-index="${i}">Editar</button>
            <button class="btn ghost small-btn" type="button" data-action="delete" data-index="${i}">Eliminar</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function render() {
  renderStats();
  renderWarnings();
  renderTable();
}

function resetForm() {
  editingIndex = null;
  $('tweet-form').reset();
  $('f-active').checked = true;
  $('f-demo').checked = false;
  $('form-title').textContent = 'Agregar tweet';
  $('save-btn').textContent = 'Agregar tweet';
  $('cancel-edit').hidden = true;
}

function fillForm(t) {
  $('f-url').value = t.url || '';
  $('f-id').value = t.id || '';
  $('f-author').value = t.author_name || '';
  $('f-handle').value = t.author_handle || '';
  $('f-date').value = t.created_at || '';
  $('f-text').value = t.text || '';
  $('f-lang').value = ['es', 'en', 'pt'].includes(t.lang) ? t.lang : 'otro';
  $('f-baseline').value = t.baseline_sentiment || '';
  $('f-tags').value = (t.tags || []).join(', ');
  $('f-active').checked = t.active !== false;
  $('f-demo').checked = Boolean(t.demo);
}

function startEdit(index) {
  const t = tweets[index];
  if (!t) return;
  editingIndex = index;
  fillForm(t);
  $('form-title').textContent = `Editar tweet ${index + 1}`;
  $('save-btn').textContent = 'Guardar cambios';
  $('cancel-edit').hidden = false;
  setStatus('Editando un tweet del banco. Guardá los cambios o cancelá.', 'info');
  $('tweet-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadCurrentBank(silent = false) {
  try {
    const res = await fetch(`./data/tweets.json?ts=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.tweets;
    if (!Array.isArray(list)) throw new Error('El archivo no contiene una lista "tweets"');
    tweets = list.map(normalizeTweet).filter((t) => t.id);
    editingIndex = null;
    resetForm();
    persistDraft();
    render();
    if (!silent) setStatus(`Banco actual cargado: ${tweets.length} tweets. Los cambios que hagas quedan como borrador local.`, 'ok');
  } catch (err) {
    if (!silent) {
      setStatus(`No se pudo cargar el banco actual (${err.message}). Podés importar un archivo JSON.`, 'error');
    } else if (tweets.length === 0) {
      setStatus('No se pudo cargar el banco actual del sitio. Importá un JSON o agregá tweets manualmente.', 'warn');
    }
  }
}

async function autofill() {
  const url = $('f-url').value.trim();
  const parsed = parseTweetUrl(url);
  if (!parsed) {
    setStatus('Pegá una URL válida de X/Twitter (…/status/ID) para autocompletar.', 'error');
    return;
  }
  if (!$('f-id').value.trim()) $('f-id').value = parsed.id;
  if (!$('f-handle').value.trim()) $('f-handle').value = parsed.handle;
  setStatus('Consultando oEmbed de X…', 'info');
  try {
    const endpoint = 'https://publish.twitter.com/oembed?omit_script=1&url=' + encodeURIComponent(
      `https://twitter.com/${parsed.handle}/status/${parsed.id}`,
    );
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.author_name) $('f-author').value = data.author_name;
    if (data.author_url) {
      const m = String(data.author_url).match(/(?:twitter|x)\.com\/([A-Za-z0-9_]+)/i);
      if (m) $('f-handle').value = m[1];
    }
    if (data.html) {
      const doc = new DOMParser().parseFromString(data.html, 'text/html');
      const p = doc.querySelector('p');
      if (p && !$('f-text').value.trim()) $('f-text').value = p.textContent.trim();
      const dateLink = [...doc.querySelectorAll('a')].find((a) => /status\//.test(a.getAttribute('href') || ''));
      if (dateLink && !$('f-date').value.trim()) $('f-date').value = dateLink.textContent.trim();
    }
    setStatus('Datos obtenidos con oEmbed. Revisá el texto y completá lo que falte antes de guardar.', 'ok');
  } catch {
    setStatus('No se pudo autocompletar automáticamente (X suele bloquear esta consulta desde el navegador). La URL ya completó ID y handle: pegá el texto a mano.', 'warn');
  }
}

function bindEvents() {
  $('f-url').addEventListener('change', () => {
    const parsed = parseTweetUrl($('f-url').value);
    if (!parsed) return;
    if (!$('f-id').value.trim()) $('f-id').value = parsed.id;
    if (!$('f-handle').value.trim()) $('f-handle').value = parsed.handle;
  });

  $('autofill-btn').addEventListener('click', autofill);

  $('clear-form').addEventListener('click', () => {
    resetForm();
    setStatus('', 'info');
  });

  $('cancel-edit').addEventListener('click', () => {
    resetForm();
    setStatus('Edición cancelada.', 'info');
  });

  $('tweet-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = $('f-url').value.trim();
    const parsed = parseTweetUrl(url);
    const id = $('f-id').value.trim() || (parsed ? parsed.id : '');
    const text = $('f-text').value.trim();

    if (!text) { setStatus('El texto del tweet es obligatorio.', 'error'); return; }
    if (!id) { setStatus('Falta el ID del tweet: pegalo o usá una URL de X/Twitter válida.', 'error'); return; }
    if (!/^[A-Za-z0-9_-]+$/.test(id)) {
      setStatus('El ID solo puede tener letras, números, guiones y guiones bajos.', 'error');
      return;
    }
    const duplicate = tweets.findIndex((t, i) => t.id === id && i !== editingIndex);
    if (duplicate >= 0) { setStatus(`Ya existe un tweet con el ID ${id}.`, 'error'); return; }

    const handle = $('f-handle').value.trim().replace(/^@/, '') || (parsed ? parsed.handle : '');
    const item = normalizeTweet({
      id,
      text,
      author_name: $('f-author').value.trim(),
      author_handle: handle,
      created_at: $('f-date').value.trim(),
      url: url || (handle ? `https://x.com/${handle}/status/${id}` : ''),
      lang: $('f-lang').value,
      tags: $('f-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
      baseline_sentiment: $('f-baseline').value || null,
      demo: $('f-demo').checked,
      active: $('f-active').checked,
    });

    let message;
    if (editingIndex !== null) {
      tweets[editingIndex] = item;
      message = `Tweet ${id} actualizado.`;
    } else {
      tweets.push(item);
      message = `Tweet ${id} agregado.`;
    }
    persistDraft();
    resetForm();
    render();
    setStatus(`${message} Acordate de descargar tweets.json y subirlo a data/ en el repositorio.`, 'ok');
  });

  $('tweet-rows').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const index = Number(btn.dataset.index);
    if (btn.dataset.action === 'edit') {
      startEdit(index);
    } else if (btn.dataset.action === 'delete') {
      const t = tweets[index];
      if (!t) return;
      if (!confirm(`¿Eliminar el tweet ${t.id} del banco?`)) return;
      tweets.splice(index, 1);
      if (editingIndex === index) resetForm();
      else if (editingIndex !== null && editingIndex > index) editingIndex -= 1;
      persistDraft();
      render();
      setStatus(`Tweet ${t.id} eliminado.`, 'info');
    }
  });

  $('export-json').addEventListener('click', () => {
    downloadFile('tweets.json', JSON.stringify(exportObject(), null, 2) + '\n', 'application/json');
    setStatus('Archivo tweets.json descargado. Reemplazá data/tweets.json en el repositorio y hacé commit.', 'ok');
  });

  $('copy-json').addEventListener('click', async () => {
    const content = JSON.stringify(exportObject(), null, 2);
    try {
      await navigator.clipboard.writeText(content);
      setStatus('JSON copiado al portapapeles.', 'ok');
    } catch {
      setStatus('No se pudo copiar al portapapeles en este navegador. Usá «Descargar tweets.json».', 'warn');
    }
  });

  $('load-current').addEventListener('click', () => loadCurrentBank(false));

  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const list = Array.isArray(data) ? data : data.tweets;
      if (!Array.isArray(list)) throw new Error('El archivo no contiene una lista "tweets".');
      const normalized = list.map(normalizeTweet).filter((t) => t.id && t.text);
      if (normalized.length === 0) throw new Error('No se encontraron tweets válidos.');
      tweets = normalized;
      editingIndex = null;
      resetForm();
      persistDraft();
      render();
      setStatus(`Importados ${tweets.length} tweets desde ${file.name}.`, 'ok');
    } catch (err) {
      setStatus(`No se pudo importar: ${err.message}`, 'error');
    }
    e.target.value = '';
  });

  $('discard-draft').addEventListener('click', () => {
    if (!confirm('¿Descartar el borrador local y volver a cargar el banco publicado en data/tweets.json?')) return;
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* noop */ }
    loadCurrentBank(false);
  });
}

async function init() {
  bindEvents();
  const draft = readDraft();
  if (draft) {
    tweets = draft;
    render();
    setStatus(`Borrador local recuperado (${tweets.length} tweets). Descargá tweets.json para publicarlo.`, 'info');
  } else {
    await loadCurrentBank(true);
  }
}

init();
