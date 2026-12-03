import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.3.289/pdf.min.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.3.289/pdf.worker.min.mjs";

/* ============ utilidades compartidas ============ */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let uid = 0;
const nextId = () => 'id' + (uid++);

let toastTimer;
function toast(msg, isErr) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('err', !!isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

function setProgress(id, pct, label) {
  const wrap = $('#' + id + '-prog');
  if (!wrap) return;
  wrap.hidden = false;
  wrap.querySelector('.fill').style.width = pct + '%';
  wrap.querySelector('.proglabel').textContent = label || `Procesando… ${pct}%`;
}
function hideProgress(id) {
  const wrap = $('#' + id + '-prog');
  if (wrap) wrap.hidden = true;
}

function showResult(id, blob, filename, extra) {
  const el = $('#' + id + '-result');
  const url = URL.createObjectURL(blob);
  let sub = formatBytes(blob.size);
  if (extra && extra.before) {
    const pct = Math.round((1 - extra.after / extra.before) * 100);
    sub = `${formatBytes(extra.before)} → ${formatBytes(extra.after)}` + (pct > 0 ? ` · ${pct}% menos` : '');
  }
  el.innerHTML = `<span class="rt"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m5 13 4 4L19 7"/></svg><span><b>Listo.</b> ${filename}<span class="rsub">${sub}</span></span></span>`;
  const a = document.createElement('a');
  a.className = 'btn solid';
  a.href = url;
  a.download = filename;
  a.textContent = 'Descargar';
  el.appendChild(a);
  el.hidden = false;
}
function clearResult(id) {
  const el = $('#' + id + '-result');
  if (el) { el.hidden = true; el.innerHTML = ''; }
}

function parseRanges(str, max) {
  const out = new Set();
  str.split(',').forEach(part => {
    part = part.trim();
    if (!part) return;
    if (part.includes('-')) {
      const [a, b] = part.split('-').map(s => parseInt(s.trim(), 10));
      if (!isNaN(a) && !isNaN(b)) {
        const lo = Math.min(a, b), hi = Math.max(a, b);
        for (let i = lo; i <= hi; i++) if (i >= 1 && i <= max) out.add(i);
      }
    } else {
      const n = parseInt(part, 10);
      if (!isNaN(n) && n >= 1 && n <= max) out.add(n);
    }
  });
  return Array.from(out).sort((a, b) => a - b).map(n => n - 1);
}

function hexToRgb01(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return { r: 0.4, g: 0.4, b: 0.4 };
  return { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 };
}

function rangesToString(indicesSet) {
  const arr = Array.from(indicesSet).sort((a, b) => a - b).map(i => i + 1);
  if (!arr.length) return '';
  const parts = [];
  let start = arr[0], prev = arr[0];
  for (let i = 1; i <= arr.length; i++) {
    const cur = arr[i];
    if (cur === prev + 1) { prev = cur; continue; }
    parts.push(start === prev ? String(start) : `${start}-${prev}`);
    start = cur; prev = cur;
  }
  return parts.join(', ');
}

function baseName(inputEl, fallback) {
  const clean = (inputEl.value || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\.[a-zA-Z0-9]{1,5}$/, '')
    .trim();
  return clean || fallback;
}

async function renderPdfThumb(pdfDoc, pageNum, targetWidth = 150) {
  const page = await pdfDoc.getPage(pageNum);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = targetWidth / vp1.width;
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = vp.width; canvas.height = vp.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  return canvas;
}

/* ============ drag & drop reordering ============ */
function attachDrag(el) {
  el.draggable = true;
  el.addEventListener('dragstart', () => el.classList.add('drag'));
  el.addEventListener('dragend', () => el.classList.remove('drag'));
}
function getDragAfterElement(container, x, y, dragging) {
  const items = Array.from(container.children).filter(el => el !== dragging);
  let closest = { dist: Infinity, el: null, after: false };
  for (const el of items) {
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < closest.dist) closest = { dist, el, after: x > cx };
  }
  if (!closest.el) return null;
  return closest.after ? closest.el.nextSibling : closest.el;
}
function makeSortable(container, arr) {
  container.addEventListener('dragover', e => {
    e.preventDefault();
    const dragging = container.querySelector('.drag');
    if (!dragging) return;
    const after = getDragAfterElement(container, e.clientX, e.clientY, dragging);
    if (after == null) container.appendChild(dragging);
    else container.insertBefore(dragging, after);
  });
  container.addEventListener('drop', e => {
    e.preventDefault();
    const ids = Array.from(container.children).map(el => el.dataset.id);
    arr.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  });
}

/* ============ dropzone ============ */
function setupDropzone(el, onFiles) {
  const input = el.querySelector('input[type=file]');
  const accept = (el.dataset.accept || '').split(',').filter(Boolean);
  el.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    if (input.files.length) onFiles(filterFiles(Array.from(input.files), accept));
    input.value = '';
  });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('over');
    const files = filterFiles(Array.from(e.dataTransfer.files), accept);
    if (files.length) onFiles(files);
    else toast('Ese tipo de archivo no es compatible con esta herramienta.', true);
  });
}
function filterFiles(files, accept) {
  if (!accept.length) return files;
  return files.filter(f => accept.includes(f.type));
}

/* ============ navegacion entre herramientas ============ */
const toolsSection = $('#tools');
$$('.tcard').forEach(card => {
  card.addEventListener('click', () => {
    const tool = card.dataset.tool;
    toolsSection.hidden = true;
    $$('.workspace').forEach(w => w.hidden = true);
    $('#ws-' + tool).hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});
const SINGLE_FILE_TOOLS = ['split', 'compress', 'pdf2img', 'watermark', 'pagenum', 'rotate', 'sign', 'unlock', 'mail'];
$$('.workspace .back').forEach(btn => {
  btn.addEventListener('click', () => {
    const ws = btn.closest('.workspace');
    const tool = ws.id.replace('ws-', '');
    ws.hidden = true;
    toolsSection.hidden = false;
    if (SINGLE_FILE_TOOLS.includes(tool)) {
      const drop = ws.querySelector('.drop');
      const body = document.getElementById(tool + '-body');
      if (drop) { drop.hidden = false; const input = drop.querySelector('input[type=file]'); if (input) input.value = ''; }
      if (body) body.hidden = true;
      clearResult(tool);
      hideProgress(tool);
    } else if (tool === 'organize') {
      const resetBtn = document.getElementById('organize-reset');
      if (resetBtn && !resetBtn.hidden) resetBtn.click();
    } else if (tool === 'compare') {
      ['A', 'B'].forEach(k => {
        const d = document.getElementById('compare-drop' + k);
        if (d) { d.hidden = false; const input = d.querySelector('input[type=file]'); if (input) input.value = ''; }
        const info = document.getElementById('compare-info' + k);
        if (info) info.textContent = '';
      });
      const out = document.getElementById('compare-out');
      if (out) out.innerHTML = '';
      const runBtn = document.getElementById('compare-run');
      if (runBtn) runBtn.disabled = true;
      hideProgress('compare');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

/* ============================================================
   1. UNIR PDF
   ============================================================ */
(function initMerge() {
  const drop = $('#ws-merge .drop');
  const list = $('#merge-list');
  const runBtn = $('#merge-run');
  const countLbl = $('#merge-count');
  const items = [];

  function render() {
    list.innerHTML = '';
    items.forEach(it => {
      const row = document.createElement('div');
      row.className = 'frow';
      row.dataset.id = it.id;
      row.innerHTML = `
        <span class="fdrag"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="6" r="1.3"/><circle cx="8" cy="12" r="1.3"/><circle cx="8" cy="18" r="1.3"/><circle cx="16" cy="6" r="1.3"/><circle cx="16" cy="12" r="1.3"/><circle cx="16" cy="18" r="1.3"/></svg></span>
        <span class="fico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/></svg></span>
        <span class="fnm">${it.file.name}</span>
        <span class="fsz">${formatBytes(it.file.size)}</span>
        <button class="btn sq ghost fdel" title="Quitar"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>`;
      attachDrag(row);
      row.querySelector('.fdel').addEventListener('click', () => {
        const i = items.findIndex(x => x.id === it.id);
        if (i > -1) items.splice(i, 1);
        render();
      });
      list.appendChild(row);
    });
    makeSortable(list, items);
    runBtn.disabled = items.length < 2;
    countLbl.textContent = items.length ? `${items.length} archivo${items.length === 1 ? '' : 's'}` : '';
    clearResult('merge');
  }

  setupDropzone(drop, files => {
    files.forEach(f => items.push({ id: nextId(), file: f }));
    render();
  });

  runBtn.addEventListener('click', async () => {
    if (items.length < 2) return;
    runBtn.disabled = true;
    setProgress('merge', 0, `Uniendo 0/${items.length}…`);
    try {
      const out = await PDFLib.PDFDocument.create();
      for (let i = 0; i < items.length; i++) {
        const bytes = await items[i].file.arrayBuffer();
        const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach(p => out.addPage(p));
        setProgress('merge', Math.round(((i + 1) / items.length) * 100), `Uniendo ${i + 1}/${items.length}…`);
      }
      const bytes = await out.save();
      const name = baseName($('#merge-filename'), 'unido') + '.pdf';
      showResult('merge', new Blob([bytes], { type: 'application/pdf' }), name);
      toast('PDF unido correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo unir los PDF. Verifica que los archivos no estén dañados.', true);
    } finally {
      hideProgress('merge');
      runBtn.disabled = items.length < 2;
    }
  });
})();

/* ============================================================
   2. ORGANIZAR PAGINAS
   ============================================================ */
(function initOrganize() {
  const drop = $('#ws-organize .drop');
  const grid = $('#organize-grid');
  const runBtn = $('#organize-run');
  const resetBtn = $('#organize-reset');
  const countLbl = $('#organize-count');
  let bytes = null;
  let pages = []; // {id, orig, rot}

  function renumber() {
    Array.from(grid.children).forEach((card, i) => {
      card.querySelector('.pnum').textContent = i + 1;
    });
  }

  async function load(file) {
    bytes = await file.arrayBuffer();
    pages = [];
    grid.innerHTML = '';
    drop.hidden = true;
    resetBtn.hidden = false;
    countLbl.textContent = 'Cargando páginas…';
    try {
      const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      const n = pdfDoc.numPages;
      for (let i = 0; i < n; i++) {
        const page = await pdfDoc.getPage(i + 1);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = 150 / vp1.width;
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        const item = { id: nextId(), orig: i, rot: 0 };
        pages.push(item);
        grid.appendChild(buildCard(item, canvas));
      }
      makeSortable(grid, pages);
      renumber();
      countLbl.textContent = `${n} página${n === 1 ? '' : 's'}`;
      runBtn.disabled = false;
    } catch (err) {
      console.error(err);
      toast('No se pudo leer el PDF. Verifica que el archivo no esté dañado o protegido.', true);
      resetView();
    }
  }

  function buildCard(item, canvas) {
    const card = document.createElement('div');
    card.className = 'pcard';
    card.dataset.id = item.id;
    canvas.style.transform = `rotate(${item.rot}deg)`;
    card.appendChild(canvas);
    const num = document.createElement('span');
    num.className = 'pnum';
    card.appendChild(num);
    const bar = document.createElement('div');
    bar.className = 'pbar';
    bar.innerHTML = `
      <button class="pbtn rot" title="Rotar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg></button>
      <button class="pbtn del" title="Eliminar página"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>`;
    card.appendChild(bar);
    attachDrag(card);
    bar.querySelector('.rot').addEventListener('click', e => {
      e.stopPropagation();
      item.rot = (item.rot + 90) % 360;
      canvas.style.transform = `rotate(${item.rot}deg)`;
    });
    bar.querySelector('.del').addEventListener('click', e => {
      e.stopPropagation();
      const i = pages.findIndex(p => p.id === item.id);
      if (i > -1) pages.splice(i, 1);
      card.remove();
      renumber();
      countLbl.textContent = `${pages.length} página${pages.length === 1 ? '' : 's'}`;
      runBtn.disabled = pages.length === 0;
    });
    return card;
  }

  function resetView() {
    bytes = null; pages = [];
    grid.innerHTML = '';
    drop.hidden = false;
    resetBtn.hidden = true;
    countLbl.textContent = '';
    runBtn.disabled = true;
    clearResult('organize');
  }

  grid.addEventListener('drop', renumber);
  resetBtn.addEventListener('click', resetView);
  setupDropzone(drop, files => files[0] && load(files[0]));

  runBtn.addEventListener('click', async () => {
    if (!bytes || !pages.length) return;
    runBtn.disabled = true;
    setProgress('organize', 30, 'Generando PDF…');
    try {
      const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      const out = await PDFLib.PDFDocument.create();
      const copied = await out.copyPages(src, pages.map(p => p.orig));
      copied.forEach((pg, i) => {
        const rot = pages[i].rot;
        if (rot) pg.setRotation(PDFLib.degrees((pg.getRotation().angle || 0) + rot));
        out.addPage(pg);
      });
      setProgress('organize', 80, 'Guardando…');
      const outBytes = await out.save();
      const name = baseName($('#organize-filename'), 'organizado') + '.pdf';
      showResult('organize', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('PDF organizado correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo generar el PDF.', true);
    } finally {
      hideProgress('organize');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   3. DIVIDIR PDF
   ============================================================ */
(function initSplit() {
  const drop = $('#ws-split .drop');
  const body = $('#split-body');
  const info = $('#split-info');
  const modeSeg = $('#split-mode');
  const rangeField = $('#split-range-field');
  const rangeInput = $('#split-range');
  const grid = $('#split-grid');
  const filenameInput = $('#split-filename');
  const extBadge = $('#split-ext');
  const runBtn = $('#split-run');
  let bytes = null, pageCount = 0, mode = 'range';
  const selected = new Set();

  modeSeg.addEventListener('click', e => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn) return;
    mode = btn.dataset.mode;
    $$('button', modeSeg).forEach(b => b.setAttribute('aria-pressed', b === btn));
    rangeField.hidden = mode !== 'range';
    extBadge.textContent = mode === 'range' ? '.pdf' : '.zip';
  });

  async function renderGrid() {
    grid.innerHTML = '';
    selected.clear();
    const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    for (let i = 0; i < pageCount; i++) {
      const canvas = await renderPdfThumb(pdfDoc, i + 1, 128);
      const card = document.createElement('div');
      card.className = 'pcard';
      card.appendChild(canvas);
      const num = document.createElement('span');
      num.className = 'pnum';
      num.textContent = i + 1;
      card.appendChild(num);
      card.addEventListener('click', () => {
        if (selected.has(i)) selected.delete(i); else selected.add(i);
        card.classList.toggle('sel');
        rangeInput.value = rangesToString(selected);
      });
      grid.appendChild(card);
    }
  }

  rangeInput.addEventListener('input', () => {
    const idx = parseRanges(rangeInput.value, pageCount);
    selected.clear();
    idx.forEach(i => selected.add(i));
    Array.from(grid.children).forEach((card, i) => card.classList.toggle('sel', selected.has(i)));
  });

  setupDropzone(drop, async files => {
    const file = files[0];
    if (!file) return;
    try {
      bytes = await file.arrayBuffer();
      const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      pageCount = src.getPageCount();
      info.textContent = `${file.name} · ${pageCount} páginas`;
      drop.hidden = true;
      body.hidden = false;
      rangeInput.value = '';
      rangeInput.placeholder = `Ej: 1-3, 5, 8-${pageCount}`;
      clearResult('split');
      renderGrid();
    } catch (err) {
      console.error(err);
      toast('No se pudo leer el PDF.', true);
    }
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    runBtn.disabled = true;
    try {
      if (mode === 'range') {
        const idx = parseRanges(rangeInput.value, pageCount);
        if (!idx.length) { toast('Indica al menos una página válida.', true); return; }
        setProgress('split', 40, 'Extrayendo páginas…');
        const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        const out = await PDFLib.PDFDocument.create();
        const copied = await out.copyPages(src, idx);
        copied.forEach(p => out.addPage(p));
        const outBytes = await out.save();
        const name = baseName(filenameInput, 'extraido') + '.pdf';
        showResult('split', new Blob([outBytes], { type: 'application/pdf' }), name);
      } else {
        const zip = new JSZip();
        const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        for (let i = 0; i < pageCount; i++) {
          const out = await PDFLib.PDFDocument.create();
          const [p] = await out.copyPages(src, [i]);
          out.addPage(p);
          const b = await out.save();
          zip.file(`pagina-${String(i + 1).padStart(3, '0')}.pdf`, b);
          setProgress('split', Math.round(((i + 1) / pageCount) * 100), `Página ${i + 1}/${pageCount}…`);
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const name = baseName(filenameInput, 'paginas') + '.zip';
        showResult('split', zipBlob, name);
      }
      toast('PDF dividido correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo dividir el PDF.', true);
    } finally {
      hideProgress('split');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   4. COMPRIMIR PDF
   ============================================================ */
(function initCompress() {
  const drop = $('#ws-compress .drop');
  const body = $('#compress-body');
  const info = $('#compress-info');
  const levelSeg = $('#compress-level');
  const runBtn = $('#compress-run');
  let file = null, level = 'mid';
  const LEVELS = {
    low: { scale: 1.0, quality: 0.42 },
    mid: { scale: 1.4, quality: 0.65 },
    high: { scale: 2.0, quality: 0.82 }
  };

  levelSeg.addEventListener('click', e => {
    const btn = e.target.closest('button[data-lvl]');
    if (!btn) return;
    level = btn.dataset.lvl;
    $$('button', levelSeg).forEach(b => b.setAttribute('aria-pressed', b === btn));
  });

  setupDropzone(drop, files => {
    file = files[0];
    if (!file) return;
    info.textContent = `${file.name} · ${formatBytes(file.size)}`;
    drop.hidden = true;
    body.hidden = false;
    clearResult('compress');
  });

  runBtn.addEventListener('click', async () => {
    if (!file) return;
    runBtn.disabled = true;
    try {
      const originalBytes = await file.arrayBuffer();
      const cfg = LEVELS[level];
      const pdfDoc = await pdfjsLib.getDocument({ data: originalBytes.slice(0) }).promise;
      const n = pdfDoc.numPages;
      const out = await PDFLib.PDFDocument.create();
      for (let i = 0; i < n; i++) {
        const page = await pdfDoc.getPage(i + 1);
        const vp1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: cfg.scale });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', cfg.quality));
        const imgBytes = await blob.arrayBuffer();
        const img = await out.embedJpg(imgBytes);
        const pg = out.addPage([vp1.width, vp1.height]);
        pg.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
        setProgress('compress', Math.round(((i + 1) / n) * 100), `Página ${i + 1}/${n}…`);
      }
      const outBytes = await out.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const name = baseName($('#compress-filename'), 'comprimido') + '.pdf';
      showResult('compress', blob, name, { before: file.size, after: blob.size });
      toast('PDF comprimido correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo comprimir el PDF.', true);
    } finally {
      hideProgress('compress');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   5. IMAGENES A PDF
   ============================================================ */
(function initImg2Pdf() {
  const drop = $('#ws-img2pdf .drop');
  const grid = $('#img2pdf-grid');
  const runBtn = $('#img2pdf-run');
  const countLbl = $('#img2pdf-count');
  const fitSel = $('#img2pdf-fit');
  const items = [];

  function render() {
    grid.innerHTML = '';
    items.forEach(it => {
      const card = document.createElement('div');
      card.className = 'pcard';
      card.dataset.id = it.id;
      const img = document.createElement('img');
      img.src = it.url;
      card.appendChild(img);
      const bar = document.createElement('div');
      bar.className = 'pbar';
      bar.innerHTML = `<button class="pbtn del" title="Quitar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>`;
      card.appendChild(bar);
      attachDrag(card);
      bar.querySelector('.del').addEventListener('click', e => {
        e.stopPropagation();
        const i = items.findIndex(x => x.id === it.id);
        if (i > -1) items.splice(i, 1);
        render();
      });
      grid.appendChild(card);
    });
    makeSortable(grid, items);
    runBtn.disabled = items.length === 0;
    countLbl.textContent = items.length ? `${items.length} imagen${items.length === 1 ? '' : 'es'}` : '';
    clearResult('img2pdf');
  }

  setupDropzone(drop, files => {
    files.forEach(f => items.push({ id: nextId(), file: f, url: URL.createObjectURL(f) }));
    render();
  });

  runBtn.addEventListener('click', async () => {
    if (!items.length) return;
    runBtn.disabled = true;
    const A4 = [595.28, 841.89];
    try {
      const out = await PDFLib.PDFDocument.create();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const bytes = await it.file.arrayBuffer();
        const img = it.file.type === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
        const pxW = img.width, pxH = img.height;
        if (fitSel.value === 'a4') {
          const pg = out.addPage(A4);
          const margin = 36;
          const maxW = A4[0] - margin * 2, maxH = A4[1] - margin * 2;
          const ratio = Math.min(maxW / pxW, maxH / pxH, 1);
          const w = pxW * ratio, h = pxH * ratio;
          pg.drawImage(img, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h });
        } else {
          const w = pxW * 72 / 96, h = pxH * 72 / 96;
          const pg = out.addPage([w, h]);
          pg.drawImage(img, { x: 0, y: 0, width: w, height: h });
        }
        setProgress('img2pdf', Math.round(((i + 1) / items.length) * 100), `Imagen ${i + 1}/${items.length}…`);
      }
      const outBytes = await out.save();
      const name = baseName($('#img2pdf-filename'), 'imagenes') + '.pdf';
      showResult('img2pdf', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('PDF creado correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo crear el PDF.', true);
    } finally {
      hideProgress('img2pdf');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   6. PDF A IMAGENES
   ============================================================ */
(function initPdf2Img() {
  const drop = $('#ws-pdf2img .drop');
  const body = $('#pdf2img-body');
  const info = $('#pdf2img-info');
  const formatSel = $('#pdf2img-format');
  const scaleSel = $('#pdf2img-scale');
  const filenameInput = $('#pdf2img-filename');
  const extBadge = $('#pdf2img-ext');
  const runBtn = $('#pdf2img-run');
  let bytes = null, fileBase = 'pdf';

  function updateExtBadge() {
    extBadge.textContent = '.' + (formatSel.value === 'png' ? 'png' : 'jpg');
  }
  formatSel.addEventListener('change', updateExtBadge);

  setupDropzone(drop, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(b => {
      bytes = b;
      fileBase = file.name.replace(/\.pdf$/i, '') || 'pdf';
      filenameInput.value = fileBase;
      updateExtBadge();
      info.textContent = `${file.name} · ${formatBytes(file.size)}`;
      drop.hidden = true;
      body.hidden = false;
      clearResult('pdf2img');
    });
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    runBtn.disabled = true;
    try {
      const scale = parseFloat(scaleSel.value);
      const type = formatSel.value === 'png' ? 'image/png' : 'image/jpeg';
      const ext = formatSel.value === 'png' ? 'png' : 'jpg';
      const base = baseName(filenameInput, fileBase);
      const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      const n = pdfDoc.numPages;
      const blobs = [];
      for (let i = 0; i < n; i++) {
        const page = await pdfDoc.getPage(i + 1);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        const blob = await new Promise(res => canvas.toBlob(res, type, 0.9));
        blobs.push(blob);
        setProgress('pdf2img', Math.round(((i + 1) / n) * 100), `Página ${i + 1}/${n}…`);
      }
      if (blobs.length === 1) {
        showResult('pdf2img', blobs[0], `${base}.${ext}`);
      } else {
        const zip = new JSZip();
        blobs.forEach((b, i) => zip.file(`${base}-${String(i + 1).padStart(3, '0')}.${ext}`, b));
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        showResult('pdf2img', zipBlob, `${base}-imagenes.zip`);
      }
      toast('Imágenes exportadas correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo exportar el PDF.', true);
    } finally {
      hideProgress('pdf2img');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   7. MARCA DE AGUA
   ============================================================ */
(function initWatermark() {
  const drop = $('#ws-watermark .drop');
  const body = $('#watermark-body');
  const info = $('#watermark-info');
  const textInput = $('#watermark-text');
  const sizeInput = $('#watermark-size');
  const sizeVal = $('#watermark-size-val');
  const opInput = $('#watermark-op');
  const opVal = $('#watermark-op-val');
  const rotSel = $('#watermark-rot');
  const colorInput = $('#watermark-color');
  const runBtn = $('#watermark-run');
  let bytes = null;

  sizeInput.addEventListener('input', () => sizeVal.textContent = sizeInput.value);
  opInput.addEventListener('input', () => opVal.textContent = opInput.value);

  setupDropzone(drop, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(b => {
      bytes = b;
      info.textContent = `${file.name} · ${formatBytes(file.size)}`;
      drop.hidden = true;
      body.hidden = false;
      clearResult('watermark');
    });
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    const text = textInput.value.trim();
    if (!text) { toast('Escribe el texto de la marca de agua.', true); return; }
    runBtn.disabled = true;
    setProgress('watermark', 30, 'Aplicando marca de agua…');
    try {
      const pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      const font = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const size = parseInt(sizeInput.value, 10);
      const opacity = parseInt(opInput.value, 10) / 100;
      const rotation = parseInt(rotSel.value, 10);
      const { r, g, b } = hexToRgb01(colorInput.value);
      const textWidth = font.widthOfTextAtSize(text, size);
      pdfDoc.getPages().forEach(page => {
        const { width, height } = page.getSize();
        page.drawText(text, {
          x: width / 2 - textWidth / 2,
          y: height / 2,
          size, font, opacity,
          color: PDFLib.rgb(r, g, b),
          rotate: PDFLib.degrees(rotation)
        });
      });
      setProgress('watermark', 80, 'Guardando…');
      const outBytes = await pdfDoc.save();
      const name = baseName($('#watermark-filename'), 'con-marca-de-agua') + '.pdf';
      showResult('watermark', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('Marca de agua aplicada.');
    } catch (err) {
      console.error(err);
      toast('No se pudo aplicar la marca de agua.', true);
    } finally {
      hideProgress('watermark');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   8. NUMERAR PAGINAS
   ============================================================ */
(function initPageNum() {
  const drop = $('#ws-pagenum .drop');
  const body = $('#pagenum-body');
  const info = $('#pagenum-info');
  const posSel = $('#pagenum-pos');
  const fmtSel = $('#pagenum-fmt');
  const startInput = $('#pagenum-start');
  const runBtn = $('#pagenum-run');
  let bytes = null;

  setupDropzone(drop, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(b => {
      bytes = b;
      info.textContent = `${file.name} · ${formatBytes(file.size)}`;
      drop.hidden = true;
      body.hidden = false;
      clearResult('pagenum');
    });
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    runBtn.disabled = true;
    setProgress('pagenum', 30, 'Numerando páginas…');
    try {
      const pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      const font = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();
      const total = pages.length;
      const start = parseInt(startInput.value, 10) || 1;
      const size = 10;
      const margin = 28;
      pages.forEach((page, i) => {
        const label = fmtSel.value === 'n-total'
          ? `Página ${start + i} de ${total}`
          : String(start + i);
        const { width, height } = page.getSize();
        const tw = font.widthOfTextAtSize(label, size);
        const pos = posSel.value;
        let x, y;
        if (pos === 'bc') { x = width / 2 - tw / 2; y = margin; }
        else if (pos === 'br') { x = width - margin - tw; y = margin; }
        else if (pos === 'bl') { x = margin; y = margin; }
        else if (pos === 'tc') { x = width / 2 - tw / 2; y = height - margin; }
        else { x = width - margin - tw; y = height - margin; }
        page.drawText(label, { x, y, size, font, color: PDFLib.rgb(0.3, 0.3, 0.32) });
      });
      setProgress('pagenum', 80, 'Guardando…');
      const outBytes = await pdfDoc.save();
      const name = baseName($('#pagenum-filename'), 'numerado') + '.pdf';
      showResult('pagenum', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('Páginas numeradas correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo numerar el PDF.', true);
    } finally {
      hideProgress('pagenum');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   9. ROTAR PDF
   ============================================================ */
(function initRotate() {
  const drop = $('#ws-rotate .drop');
  const body = $('#rotate-body');
  const info = $('#rotate-info');
  const dirSeg = $('#rotate-dir');
  const runBtn = $('#rotate-run');
  let bytes = null, deg = 90;

  dirSeg.addEventListener('click', e => {
    const btn = e.target.closest('button[data-deg]');
    if (!btn) return;
    deg = parseInt(btn.dataset.deg, 10);
    $$('button', dirSeg).forEach(b => b.setAttribute('aria-pressed', b === btn));
  });

  setupDropzone(drop, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(b => {
      bytes = b;
      info.textContent = `${file.name} · ${formatBytes(file.size)}`;
      drop.hidden = true;
      body.hidden = false;
      clearResult('rotate');
    });
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    runBtn.disabled = true;
    setProgress('rotate', 40, 'Rotando páginas…');
    try {
      const pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      pdfDoc.getPages().forEach(page => {
        page.setRotation(PDFLib.degrees((page.getRotation().angle || 0) + deg));
      });
      const outBytes = await pdfDoc.save();
      const name = baseName($('#rotate-filename'), 'rotado') + '.pdf';
      showResult('rotate', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('PDF rotado correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo rotar el PDF.', true);
    } finally {
      hideProgress('rotate');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   10. FIRMAR PDF
   ============================================================ */
(function initSign() {
  const drop = $('#ws-sign .drop');
  const body = $('#sign-body');
  const info = $('#sign-info');
  const pad = $('#sign-pad');
  const clearBtn = $('#sign-clear');
  const pageSel = $('#sign-page');
  const posSel = $('#sign-pos');
  const sizeInput = $('#sign-size');
  const sizeVal = $('#sign-size-val');
  const runBtn = $('#sign-run');
  let bytes = null, hasSignature = false;
  const ctx = pad.getContext('2d');
  let drawing = false, lastX = 0, lastY = 0;

  function padPos(e) {
    const r = pad.getBoundingClientRect();
    const scaleX = pad.width / r.width, scaleY = pad.height / r.height;
    return { x: (e.clientX - r.left) * scaleX, y: (e.clientY - r.top) * scaleY };
  }
  pad.addEventListener('pointerdown', e => {
    drawing = true;
    const p = padPos(e);
    lastX = p.x; lastY = p.y;
    pad.setPointerCapture(e.pointerId);
  });
  pad.addEventListener('pointermove', e => {
    if (!drawing) return;
    const p = padPos(e);
    ctx.strokeStyle = '#111114'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(lastX, lastY); ctx.lineTo(p.x, p.y); ctx.stroke();
    lastX = p.x; lastY = p.y;
    hasSignature = true;
  });
  pad.addEventListener('pointerup', () => drawing = false);
  pad.addEventListener('pointerleave', () => drawing = false);
  clearBtn.addEventListener('click', () => {
    ctx.clearRect(0, 0, pad.width, pad.height);
    hasSignature = false;
  });
  sizeInput.addEventListener('input', () => sizeVal.textContent = sizeInput.value);

  setupDropzone(drop, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(async b => {
      bytes = b;
      info.textContent = `${file.name} · ${formatBytes(file.size)}`;
      drop.hidden = true;
      body.hidden = false;
      clearResult('sign');
      try {
        const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
        const n = src.getPageCount();
        pageSel.innerHTML = '';
        for (let i = 0; i < n; i++) {
          const opt = document.createElement('option');
          opt.value = i; opt.textContent = `Página ${i + 1}`;
          pageSel.appendChild(opt);
        }
      } catch (err) {
        console.error(err);
        toast('No se pudo leer el PDF.', true);
      }
    });
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    if (!hasSignature) { toast('Dibuja tu firma antes de continuar.', true); return; }
    runBtn.disabled = true;
    setProgress('sign', 40, 'Aplicando firma…');
    try {
      const pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      const sigBlob = await new Promise(res => pad.toBlob(res, 'image/png'));
      const sigBytes = await sigBlob.arrayBuffer();
      const sigImg = await pdfDoc.embedPng(sigBytes);
      const targetW = parseInt(sizeInput.value, 10);
      const targetH = targetW * (pad.height / pad.width);
      const pages = pdfDoc.getPages();
      const idx = parseInt(pageSel.value, 10);
      const page = pages[idx];
      const { width, height } = page.getSize();
      const margin = 30;
      const pos = posSel.value;
      let x, y;
      if (pos === 'br') { x = width - margin - targetW; y = margin; }
      else if (pos === 'bl') { x = margin; y = margin; }
      else if (pos === 'bc') { x = width / 2 - targetW / 2; y = margin; }
      else { x = width - margin - targetW; y = height - margin - targetH; }
      page.drawImage(sigImg, { x, y, width: targetW, height: targetH });
      const outBytes = await pdfDoc.save();
      const name = baseName($('#sign-filename'), 'firmado') + '.pdf';
      showResult('sign', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('Firma aplicada correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo firmar el PDF.', true);
    } finally {
      hideProgress('sign');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   11. COMPARAR PDF
   ============================================================ */
(function initCompare() {
  const dropA = $('#compare-dropA');
  const dropB = $('#compare-dropB');
  const infoA = $('#compare-infoA');
  const infoB = $('#compare-infoB');
  const runBtn = $('#compare-run');
  const out = $('#compare-out');
  let bytesA = null, bytesB = null;

  function checkReady() {
    runBtn.disabled = !(bytesA && bytesB);
  }

  setupDropzone(dropA, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(b => {
      bytesA = b;
      infoA.textContent = `${file.name} · ${formatBytes(file.size)}`;
      out.innerHTML = '';
      checkReady();
    });
  });
  setupDropzone(dropB, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(b => {
      bytesB = b;
      infoB.textContent = `${file.name} · ${formatBytes(file.size)}`;
      out.innerHTML = '';
      checkReady();
    });
  });

  function diffCanvases(canvasA, canvasB) {
    const w = Math.max(canvasA.width, canvasB.width);
    const h = Math.max(canvasA.height, canvasB.height);
    const ca = document.createElement('canvas'); ca.width = w; ca.height = h;
    ca.getContext('2d').drawImage(canvasA, 0, 0);
    const cb = document.createElement('canvas'); cb.width = w; cb.height = h;
    cb.getContext('2d').drawImage(canvasB, 0, 0);
    const dataA = ca.getContext('2d').getImageData(0, 0, w, h);
    const dataB = cb.getContext('2d').getImageData(0, 0, w, h);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w; outCanvas.height = h;
    const octx = outCanvas.getContext('2d');
    const outData = octx.createImageData(w, h);
    let changed = 0;
    const total = w * h;
    for (let i = 0; i < total; i++) {
      const o = i * 4;
      const dr = Math.abs(dataA.data[o] - dataB.data[o]);
      const dg = Math.abs(dataA.data[o + 1] - dataB.data[o + 1]);
      const db = Math.abs(dataA.data[o + 2] - dataB.data[o + 2]);
      if (dr + dg + db > 45) {
        outData.data[o] = 219; outData.data[o + 1] = 39; outData.data[o + 2] = 119; outData.data[o + 3] = 235;
        changed++;
      } else {
        const gray = (dataA.data[o] + dataA.data[o + 1] + dataA.data[o + 2]) / 3;
        outData.data[o] = gray; outData.data[o + 1] = gray; outData.data[o + 2] = gray; outData.data[o + 3] = 255;
      }
    }
    octx.putImageData(outData, 0, 0);
    return { canvas: outCanvas, pct: (changed / total) * 100 };
  }

  runBtn.addEventListener('click', async () => {
    if (!bytesA || !bytesB) return;
    runBtn.disabled = true;
    out.innerHTML = '';
    try {
      const [pdfA, pdfB] = await Promise.all([
        pdfjsLib.getDocument({ data: bytesA.slice(0) }).promise,
        pdfjsLib.getDocument({ data: bytesB.slice(0) }).promise
      ]);
      const n = Math.max(pdfA.numPages, pdfB.numPages);
      for (let i = 0; i < n; i++) {
        setProgress('compare', Math.round(((i + 1) / n) * 100), `Página ${i + 1}/${n}…`);
        const card = document.createElement('div');
        card.className = 'pcard';
        const label = document.createElement('span');
        label.className = 'pnum';
        if (i >= pdfA.numPages || i >= pdfB.numPages) {
          label.textContent = `Pág. ${i + 1} · solo en ${i >= pdfA.numPages ? 'B' : 'A'}`;
          const ph = document.createElement('div');
          ph.style.cssText = 'padding:30px 10px;text-align:center;font-size:12px;color:var(--ink45)';
          ph.textContent = 'Esta página no existe en el otro documento.';
          card.appendChild(ph);
        } else {
          const canvasA = await renderPdfThumb(pdfA, i + 1, 300);
          const canvasB = await renderPdfThumb(pdfB, i + 1, 300);
          const { canvas: diffCanvas, pct } = diffCanvases(canvasA, canvasB);
          card.appendChild(diffCanvas);
          label.textContent = `Pág. ${i + 1} · ${pct < 0.05 ? 'sin cambios' : pct.toFixed(1) + '% distinto'}`;
        }
        card.appendChild(label);
        out.appendChild(card);
      }
      toast('Comparación completa.');
    } catch (err) {
      console.error(err);
      toast('No se pudo comparar los PDF.', true);
    } finally {
      hideProgress('compare');
      runBtn.disabled = false;
    }
  });
})();

/* ============================================================
   12. DESBLOQUEAR PDF
   ============================================================ */
(function initUnlock() {
  const drop = $('#ws-unlock .drop');
  const body = $('#unlock-body');
  const info = $('#unlock-info');
  const pwField = $('#unlock-pw-field');
  const pwInput = $('#unlock-password');
  const runBtn = $('#unlock-run');
  let bytes = null, pdfDocCache = null;

  async function attemptOpen(password) {
    try {
      const params = { data: bytes.slice(0) };
      if (password) params.password = password;
      pdfDocCache = await pdfjsLib.getDocument(params).promise;
      pwField.hidden = true;
    } catch (err) {
      pdfDocCache = null;
      if (err && err.name === 'PasswordException') {
        pwField.hidden = false;
        if (password) toast('Contraseña incorrecta.', true);
      } else {
        console.error(err);
        toast('No se pudo leer el PDF.', true);
      }
    }
    runBtn.disabled = !pdfDocCache;
  }

  pwInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); runBtn.click(); }
  });

  setupDropzone(drop, files => {
    const file = files[0];
    if (!file) return;
    file.arrayBuffer().then(async b => {
      bytes = b;
      pdfDocCache = null;
      pwField.hidden = true;
      pwInput.value = '';
      info.textContent = `${file.name} · ${formatBytes(file.size)}`;
      drop.hidden = true;
      body.hidden = false;
      clearResult('unlock');
      await attemptOpen();
    });
  });

  runBtn.addEventListener('click', async () => {
    if (!bytes) return;
    if (!pdfDocCache) {
      runBtn.disabled = true;
      await attemptOpen(pwInput.value);
    }
    if (!pdfDocCache) return;
    runBtn.disabled = true;
    setProgress('unlock', 10, 'Procesando…');
    try {
      const n = pdfDocCache.numPages;
      const out = await PDFLib.PDFDocument.create();
      for (let i = 0; i < n; i++) {
        const page = await pdfDocCache.getPage(i + 1);
        const vp1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85));
        const imgBytes = await blob.arrayBuffer();
        const img = await out.embedJpg(imgBytes);
        const pg = out.addPage([vp1.width, vp1.height]);
        pg.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
        setProgress('unlock', Math.round(((i + 1) / n) * 100), `Página ${i + 1}/${n}…`);
      }
      const outBytes = await out.save();
      const name = baseName($('#unlock-filename'), 'desbloqueado') + '.pdf';
      showResult('unlock', new Blob([outBytes], { type: 'application/pdf' }), name);
      toast('PDF desbloqueado correctamente.');
    } catch (err) {
      console.error(err);
      toast('No se pudo desbloquear el PDF.', true);
    } finally {
      hideProgress('unlock');
      runBtn.disabled = false;
    }
  });
})();


/* ============================================================
   13. VISOR DE CORREOS (.msg / .eml)
   ============================================================ */
(function initMail() {
  const drop = $('#ws-mail .drop');
  const body = $('#mail-body');
  const head = $('#mail-head');
  const frame = $('#mail-frame');
  const attsBox = $('#mail-atts');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const addr = (n, e) => (n && e && n !== e) ? `${n} &lt;${esc(e)}&gt;` : esc(n || e || '');
  const mimeOf = name => ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', txt: 'text/plain' }[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream');
  const urls = [];
  let libs;

  async function loadLibs() {
    if (!libs) {
      const [m, p] = await Promise.all([
        import('https://esm.sh/@kenjiuno/msgreader@1.28.0'),
        import('https://esm.sh/postal-mime@4.2.1')
      ]);
      const pick = x => (x.default && x.default.default) || x.default || x;
      libs = { MsgReader: pick(m), PostalMime: pick(p) };
    }
    return libs;
  }

  function bytesToDataUrl(bytes, mime) {
    let bin = '';
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return `data:${mime};base64,${btoa(bin)}`;
  }

  async function parseMsg(buf) {
    const { MsgReader } = await loadLibs();
    const r = new MsgReader(buf);
    const d = r.getFileData();
    if (d.error) throw new Error(d.error);
    const rec = t => (d.recipients || []).filter(x => (x.recipType || 'to') === t).map(x => addr(x.name, x.email)).join(', ');
    let html = d.bodyHtml || '';
    if (!html && d.html) html = new TextDecoder('utf-8').decode(d.html);
    const atts = [];
    (d.attachments || []).forEach((a, i) => {
      if (a.attachmentHidden && !a.pidContentId) return;
      try {
        const f = r.getAttachment(a);
        atts.push({ name: f.fileName || a.fileName || 'adjunto-' + (i + 1), bytes: f.content, mime: a.attachMimeTag || mimeOf(f.fileName || ''), cid: a.pidContentId });
      } catch (e) { /* adjunto ilegible: se omite */ }
    });
    return {
      subject: d.subject, from: addr(d.senderName, d.senderEmail), to: rec('to'), cc: rec('cc'),
      date: d.messageDeliveryTime || d.clientSubmitTime || '', html, text: d.body || '', atts
    };
  }

  async function parseEml(buf) {
    const { PostalMime } = await loadLibs();
    const m = await PostalMime.parse(buf);
    const list = l => (l || []).map(x => addr(x.name, x.address)).join(', ');
    return {
      subject: m.subject, from: m.from ? addr(m.from.name, m.from.address) : '', to: list(m.to), cc: list(m.cc),
      date: m.date || '', html: m.html || '', text: m.text || '',
      atts: (m.attachments || []).map(a => ({ name: a.filename || 'adjunto', bytes: a.content, mime: a.mimeType || 'application/octet-stream', cid: (a.contentId || '').replace(/[<>]/g, '') }))
    };
  }

  function show(m) {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    let html = m.html;
    if (html) {
      m.atts.forEach(a => {
        if (a.cid && a.mime.startsWith('image/')) html = html.split('cid:' + a.cid.replace(/[<>]/g, '')).join(bytesToDataUrl(a.bytes, a.mime));
      });
    } else {
      html = `<pre style="white-space:pre-wrap;font:14px/1.5 system-ui,sans-serif">${esc(m.text)}</pre>`;
    }
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><base target="_blank">`;
    frame.srcdoc = `<!doctype html><meta charset="utf-8">${csp}<body style="margin:12px;font-family:system-ui,sans-serif;background:#fff;color:#111">${html}`;
    let when = m.date;
    try { when = new Date(m.date).toLocaleString('es-CO'); if (when === 'Invalid Date') when = String(m.date); } catch (e) {}
    head.innerHTML = `<h3>${esc(m.subject || '(sin asunto)')}</h3>
      <dl><dt>De</dt><dd>${m.from || '—'}</dd><dt>Para</dt><dd>${m.to || '—'}</dd>${m.cc ? `<dt>Cc</dt><dd>${m.cc}</dd>` : ''}${when ? `<dt>Fecha</dt><dd>${esc(when)}</dd>` : ''}</dl>`;
    const visible = m.atts.filter(a => !(a.cid && html.includes('data:' + a.mime)));
    attsBox.innerHTML = visible.length ? `<p class="proglabel" style="margin:16px 0 8px">Adjuntos (${visible.length})</p>` : '';
    visible.forEach(a => {
      const url = URL.createObjectURL(new Blob([a.bytes], { type: a.mime }));
      urls.push(url);
      const row = document.createElement('div');
      row.className = 'frow';
      row.innerHTML = `<span class="fnm">${esc(a.name)}</span><span class="fsz">${formatBytes(a.bytes.byteLength || a.bytes.length || 0)}</span>
        <a class="btn ghost" target="_blank" rel="noopener">Abrir</a><a class="btn solid" download="${esc(a.name)}">Descargar</a>`;
      const [open, dl] = row.querySelectorAll('a');
      open.href = url; dl.href = url;
      attsBox.appendChild(row);
    });
    drop.hidden = true;
    body.hidden = false;
  }

  setupDropzone(drop, async files => {
    const f = files.find(x => /\.(msg|eml)$/i.test(x.name));
    if (!f) return toast('Elige un archivo .msg o .eml.', true);
    try {
      toast('Abriendo correo…');
      const buf = await f.arrayBuffer();
      show(/\.msg$/i.test(f.name) ? await parseMsg(buf) : await parseEml(buf));
    } catch (e) {
      console.error(e);
      toast('No se pudo leer el correo: ' + (e.message || e), true);
    }
  });

  $('#ws-mail .back').addEventListener('click', () => {
    body.hidden = true; drop.hidden = false; frame.srcdoc = ''; attsBox.innerHTML = '';
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  });
})();
