const dataNode = document.getElementById('dashboard-data');
const data = dataNode ? JSON.parse(dataNode.textContent) : {};

// ── Modal de confirmación (diseño del panel) ─────────────────────────────────
function aevumConfirm({ title = '¿Continuar?', message = '', hint = '', confirmLabel = 'Aceptar', danger = false } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('aevumModal');
    if (!backdrop) {
      resolve(window.confirm([message, hint].filter(Boolean).join('\n\n')));
      return;
    }
    const titleEl = document.getElementById('aevumModalTitle');
    const msgEl = document.getElementById('aevumModalMessage');
    const hintEl = document.getElementById('aevumModalHint');
    const btnOk = document.getElementById('aevumModalConfirm');
    const btnCancel = document.getElementById('aevumModalCancel');
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (hintEl) {
      hintEl.textContent = hint || '';
      hintEl.style.display = hint ? '' : 'none';
    }
    if (btnOk) {
      btnOk.textContent = confirmLabel;
      btnOk.classList.toggle('danger', Boolean(danger));
    }
    const close = (value) => {
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
      btnOk?.removeEventListener('click', onOk);
      btnCancel?.removeEventListener('click', onCancel);
      backdrop.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };
    const onOk = () => close(true);
    const onCancel = () => close(false);
    const onBackdrop = (e) => { if (e.target === backdrop) close(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
      if (e.key === 'Enter') close(true);
    };
    btnOk?.addEventListener('click', onOk);
    btnCancel?.addEventListener('click', onCancel);
    backdrop.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);
    backdrop.classList.add('open');
    backdrop.setAttribute('aria-hidden', 'false');
    setTimeout(() => btnCancel?.focus(), 0);
  });
}

function getActiveContext() {
  return {
    view: document.querySelector('.nav-btn.active')?.dataset.view || 'dashboard',
    catalog: document.querySelector('.catalog-tab.active')?.dataset.catalog || null,
  };
}

function activateView(view) {
  document.querySelectorAll('.nav-btn').forEach(x => x.classList.toggle('active', x.dataset.view === view));
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('active', x.id === `view-${view}`));
}

function activateCatalogTab(catalog) {
  if (!catalog) return;
  document.querySelectorAll('.catalog-tab').forEach(x => x.classList.toggle('active', x.dataset.catalog === catalog));
  document.querySelectorAll('.catalog-panel').forEach(x => x.classList.toggle('active', x.id === `catalog-${catalog}`));
}

/** Actualiza HTML del servidor sin salir de la vista actual (sin Ctrl+R). */
async function softRefreshKeepContext() {
  const ctx = getActiveContext();
  try {
    const res = await fetch(window.location.pathname + window.location.search, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'text/html' },
    });
    if (!res.ok) throw new Error('No se pudo actualizar la vista');
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    document.querySelectorAll('.catalog-panel').forEach((panel) => {
      const fresh = doc.getElementById(panel.id);
      if (fresh) panel.innerHTML = fresh.innerHTML;
    });

    const sug = document.getElementById('suggestionsList');
    const sugFresh = doc.getElementById('suggestionsList') || doc.querySelector('.suggestions-list');
    if (sug && sugFresh) sug.innerHTML = sugFresh.innerHTML;

    const badge = document.getElementById('pendingSuggestionsCount');
    const badgeFresh = doc.getElementById('pendingSuggestionsCount');
    if (badge && badgeFresh) badge.textContent = badgeFresh.textContent;

    const ver = document.getElementById('catalogVersion');
    const verFresh = doc.getElementById('catalogVersion');
    if (ver && verFresh) ver.textContent = verFresh.textContent;

    rebindCatalogUi();
    bindSuggestionButtons(document);

    activateView(ctx.view);
    if (ctx.view === 'catalogs') activateCatalogTab(ctx.catalog);
  } catch (err) {
    console.error('[AEVUM] softRefresh', err);
    sessionStorage.setItem('aevum_view', ctx.view);
    if (ctx.catalog) sessionStorage.setItem('aevum_catalog_tab', ctx.catalog);
    location.reload();
  }
}


// Navegación principal.
document.querySelectorAll('.nav-btn').forEach(button => {
  button.addEventListener('click', () => {
    sessionStorage.setItem('aevum_view', button.dataset.view);
    document.querySelectorAll('.nav-btn').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.view').forEach(x => x.classList.remove('active'));
    button.classList.add('active');
    document.getElementById(`view-${button.dataset.view}`)?.classList.add('active');
  });
});

// Pestañas CRUD.
document.querySelectorAll('.catalog-tab').forEach(button => {
  button.addEventListener('click', () => {
    sessionStorage.setItem('aevum_catalog_tab', button.dataset.catalog);
    document.querySelectorAll('.catalog-tab').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.catalog-panel').forEach(x => x.classList.remove('active'));
    button.classList.add('active');
    document.getElementById(`catalog-${button.dataset.catalog}`)?.classList.add('active');
  });
});

function filterOptions(select, attr, value) {
  if (!select) return;
  [...select.options].forEach((option, index) => {
    if (index === 0) return;
    const relation = option.dataset[attr] ?? '';
    option.hidden = Boolean(value && relation && relation !== value);
  });
  if (select.selectedOptions[0]?.hidden) select.value = '';
}

const filterState = document.getElementById('filterState');
const filterMunicipality = document.getElementById('filterMunicipality');
const filterSchool = document.getElementById('filterSchool');
function updateDashboardDependencies() {
  filterOptions(filterMunicipality, 'state', filterState?.value ?? '');
  filterOptions(filterSchool, 'municipality', filterMunicipality?.value ?? '');
}
filterState?.addEventListener('change', () => { if(filterMunicipality) filterMunicipality.value=''; if(filterSchool) filterSchool.value=''; updateDashboardDependencies(); });
filterMunicipality?.addEventListener('change', () => { if(filterSchool) filterSchool.value=''; updateDashboardDependencies(); });
updateDashboardDependencies();

// Dependencia Estado > Municipio en alta/edición de escuelas.
document.querySelectorAll('.dependent-form').forEach(form => {
  const state = form.querySelector('.state-select');
  const municipality = form.querySelector('.municipality-select');
  const update = () => filterOptions(municipality, 'state', state?.value ?? '');
  state?.addEventListener('change', () => { municipality.value=''; update(); });
  update();
});

// Búsquedas locales dentro de cada catálogo.
document.querySelectorAll('.catalog-search').forEach(input => {
  input.addEventListener('input', () => {
    const term = input.value.trim().toLocaleLowerCase('es');
    const table = input.closest('.table-card')?.querySelector('tbody');
    table?.querySelectorAll('tr').forEach(row => {
      row.hidden = Boolean(term && !(row.dataset.search ?? row.textContent).toLocaleLowerCase('es').includes(term));
    });
  });
});

const evalSearch = document.getElementById('tableSearch');
evalSearch?.addEventListener('input', () => {
  const term = evalSearch.value.trim().toLocaleLowerCase('es');
  document.querySelectorAll('#evaluationRows tr').forEach(row => {
    row.hidden = Boolean(term && !row.textContent.toLocaleLowerCase('es').includes(term));
  });
});

async function api(url, options = {}) {
  const response = await fetch(url, { headers: {'Content-Type':'application/json'}, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'No fue posible realizar el cambio');
  return body;
}

// «Guardar y agregar otra variante»: guarda y deja listo Nombre/Tipo para la
// siguiente variante. Funciona también tras un refresco (formulario nuevo) y al
// editar: el guardado lo atiende el handler de submit activo en ese momento.
document.addEventListener('click', (event) => {
  const btn = event.target.closest('.add-another-variant');
  if (!btn) return;
  const form = btn.closest('.crud-form');
  if (!form) return;
  if (!form.elements.name?.value?.trim()) { form.reportValidity(); return; }
  form.dataset.keepAdding = '1';
  form.requestSubmit();
});

// Sugerencias del Nombre según el tipo elegido (lengua o idioma): se usa la
// lista predeterminada del navegador (<datalist>), sin CSS propio.
document.addEventListener('change', (event) => {
  const select = event.target;
  if (select.name !== 'kind') return;
  const form = select.closest('.crud-form[data-type="languages"]');
  const nameInput = form?.elements?.name;
  if (nameInput) nameInput.setAttribute('list', select.value === 'idioma' ? 'language-names-idioma' : 'language-names-lengua');
});

// Crear o actualizar (sin recargar la página).
document.querySelectorAll('.crud-form').forEach(form => {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.dataset.busy === '1') return;
    form.dataset.busy = '1';
    const payload = Object.fromEntries(new FormData(form).entries());
    const keepAdding = form.dataset.keepAdding === '1';
    delete form.dataset.keepAdding;
    try {
      const id = form.dataset.editId;
      await api(id ? `/api/admin/catalog/${form.dataset.type}/${encodeURIComponent(id)}` : `/api/admin/catalog/${form.dataset.type}`, {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      delete form.dataset.editId;
      const submit = form.querySelector('button[type="submit"]');
      if (submit && submit.dataset.defaultLabel) submit.textContent = submit.dataset.defaultLabel;
      await softRefreshKeepContext();
      if (keepAdding && form.dataset.type === 'languages') {
        const fresh = document.querySelector('.crud-form[data-type="languages"]');
        if (fresh) {
          if (fresh.elements.kind) fresh.elements.kind.value = payload.kind ?? '';
          // Sincroniza la lista de sugerencias del Nombre con el tipo restaurado.
          fresh.elements.kind?.dispatchEvent(new Event('change', { bubbles: true }));
          if (fresh.elements.name) fresh.elements.name.value = payload.name ?? '';
          if (fresh.elements.variant) fresh.elements.variant.value = '';
          setTimeout(() => fresh.elements.variant?.focus(), 0);
        }
      }
    } catch (error) {
      alert(error.message);
    } finally {
      delete form.dataset.busy;
    }
  });
});

// Pasar un registro a su formulario de edición.
document.querySelectorAll('.edit-record').forEach(button => {
  button.addEventListener('click', () => {
    const type = button.dataset.type;
    const form = document.querySelector(`.crud-form[data-type="${type}"]`);
    if (!form) return;
    const record = JSON.parse(button.dataset.record);
    form.dataset.editId = button.dataset.id;
    [...form.elements].forEach(field => {
      if (!field.name || field.type === 'submit') return;
      if (record[field.name] !== undefined && record[field.name] !== null) field.value = record[field.name];
      if (field.name === 'variant' && !record.variant) field.value = '';
      if (field.name === 'active') field.value = '1';
      if (field.name.startsWith('weight_') && record.weights) field.value = record.weights[field.name.slice(-1)] ?? field.value;
    });
    if (type === 'schools') {
      const municipality = form.querySelector('.municipality-select');
      filterOptions(municipality, 'state', form.querySelector('.state-select')?.value ?? '');
      if (record.municipality_id) municipality.value = record.municipality_id;
    }
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.textContent = 'Guardar cambios';
    // En edición el botón rápido crea una variante nueva; que no parezca otro «guardar».
    const variantBtn = form.querySelector('.add-another-variant');
    if (variantBtn) variantBtn.textContent = 'Guardar y crear otra variante';
    form.scrollIntoView({behavior:'smooth', block:'start'});
  });
});

document.querySelectorAll('.delete-record').forEach(button => {
  button.addEventListener('click', async () => {
    const ok = await aevumConfirm({
      title: 'Dar de baja registro',
      message: '¿Seguro que desea dar de baja este registro del catálogo?',
      hint: 'Dejará de aparecer en la app después de sincronizar. Los históricos no se eliminan.',
      confirmLabel: 'Dar de baja',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/catalog/${button.dataset.type}/${encodeURIComponent(button.dataset.id)}`, {method:'DELETE'});
      await softRefreshKeepContext();
    } catch (error) { alert(error.message); }
  });
});

function bindSuggestionButtons(root = document) {
  // Delegación en documento: se registra una sola vez aunque la función se
  // invoque tras cada refresco del panel (evita confirmaciones duplicadas).
  if (window.__suggestionButtonsBound) return;
  window.__suggestionButtonsBound = true;
  // Delegación en documento para botones de sugerencias (aprobar / rechazar).
  document.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-suggestion]');
    if (!btn) return;
    const action = btn.dataset.action;
    const row = btn.closest('.suggestion-row');
    const name = row?.querySelector('strong')?.textContent?.trim() || 'esta sugerencia';
    const kind = row?.querySelector('.pill')?.textContent?.trim() || 'lengua/idioma';
    if (action === 'reject') {
      const ok = await aevumConfirm({
        title: 'Rechazar sugerencia',
        message: `¿Seguro que desea rechazar añadir «${name}» (${kind}) a la lista de lenguas de la base de datos?`,
        hint: 'Esta acción no se puede deshacer desde el panel.',
        confirmLabel: 'Rechazar',
        danger: true,
      });
      if (!ok) return;
    } else if (action === 'approve') {
      const ok = await aevumConfirm({
        title: 'Aprobar sugerencia',
        message: `¿Confirma aprobar «${name}» y añadirla al catálogo de lenguas de la base de datos?`,
        hint: 'La versión del catálogo se incrementará y la app podrá sincronizar el cambio.',
        confirmLabel: 'Aprobar',
        danger: false,
      });
      if (!ok) return;
    }
    try {
      await api(`/api/admin/suggestions/${btn.dataset.suggestion}/${action}`, {method:'POST', body:'{}'});
      if (typeof window.__aevumRefreshSuggestions === 'function') {
        await window.__aevumRefreshSuggestions();
      } else {
        await refreshCatalogPanel('suggestions');
      }
    } catch (error) { alert(error.message); }
  });
}
bindSuggestionButtons(document);


// Pregunta complementaria única por departamento (delegación en documento).
document.addEventListener('submit', async event => {
  const form = event.target.closest('.department-question-form');
  if (!form) return;
  event.preventDefault();
  const department = form.dataset.department;
  const questionText = form.querySelector('[name="question_text"]')?.value.trim() ?? '';
  if (!department || !questionText) return;
  const button = form.querySelector('button[type="submit"]');
  const previous = button?.textContent;
  if (button) {
    button.disabled = true;
    button.textContent = 'Guardando…';
  }
  try {
    await api(`/api/admin/department-questions/${encodeURIComponent(department)}`, {
      method: 'PUT',
      body: JSON.stringify({question_text: questionText}),
    });
    if (button) button.textContent = 'Guardado ✓';
    await refreshCatalogPanel('careers');
  } catch (error) {
    alert(error.message);
    if (button) {
      button.disabled = false;
      button.textContent = previous || 'Guardar pregunta';
    }
  }
});

// Instancias compartidas para destruir/recrear al aplicar filtros.
const chartInstances = {};

// Lenguas/idiomas: barras horizontales apiladas por variante. Cada barra es el
// nombre completo (suma sus variantes); cada segmento es una variante, con
// «Sin variante» primero y el resto agrupado en «Otras variantes» si son muchas.
function drawStackedLanguages(id, rows) {
  if (typeof Chart === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) return;
  const empty = el.parentElement?.querySelector('.chart-empty');
  const list = rows || [];
  if (!list.length) {
    chartInstances[id]?.destroy();
    delete chartInstances[id];
    el.hidden = true;
    if (empty) empty.hidden = false;
    return;
  }
  el.hidden = false;
  if (empty) empty.hidden = true;
  chartInstances[id]?.destroy();
  const palette = ['#1B396A', '#2F6AAE', '#5A8AC0', '#8FA8C8', '#B9C9DE', '#C7D3E8'];
  const names = [...new Set(list.map((r) => r.name || r.label))];
  const variantOf = (r) => (r.variant ? String(r.variant) : 'Sin variante');
  const totalsByVariant = new Map();
  for (const r of list) {
    const v = variantOf(r);
    totalsByVariant.set(v, (totalsByVariant.get(v) || 0) + Number(r.value || 0));
  }
  const ranked = [...totalsByVariant.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v);
  const keep = new Set(['Sin variante', ...ranked.filter((v) => v !== 'Sin variante').slice(0, 4)]);
  const bucketOf = (v) => (keep.has(v) ? v : 'Otras variantes');
  const hasOther = ranked.some((v) => !keep.has(v));
  // «Sin variante» solo entra a la leyenda si de verdad hay filas sin variante.
  const hasSinVariante = (totalsByVariant.get('Sin variante') || 0) > 0;
  const variantOrder = [
    ...(hasSinVariante ? ['Sin variante'] : []),
    ...ranked.filter((v) => v !== 'Sin variante' && keep.has(v)),
    ...(hasOther ? ['Otras variantes'] : []),
  ];
  const datasets = variantOrder.map((variant, idx) => ({
    label: variant,
    backgroundColor: palette[idx % palette.length],
    borderWidth: 0,
    data: names.map((name) => list
      .filter((r) => (r.name || r.label) === name && bucketOf(variantOf(r)) === variant)
      .reduce((sum, r) => sum + Number(r.value || 0), 0)),
  }));
  const chart = new Chart(el, {
    type: 'bar',
    data: { labels: names, datasets },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 9, usePointStyle: true, color: '#33423a' } },
        tooltip: { callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.x}` } },
      },
      scales: {
        x: { stacked: true, beginAtZero: true, grid: { color: 'rgba(44,66,54,.08)' }, ticks: { color: '#33423a', precision: 0 } },
        y: { stacked: true, grid: { display: false }, ticks: { color: '#33423a' } },
      },
    },
  });
  try { chartInstances[id] = chart; } catch (_) { /* el mapa aun no existe en la primera carga */ }
}

// Gráficas del tablero.
if (typeof Chart !== 'undefined') {
  const ink = '#33423a';
  const grid = 'rgba(44,66,54,.08)';
  const palette = ['#1B396A','#2F6AAE','#5A8AC0','#8FA8C8','#B9C9DE','#C7D3E8','#DCE5F1','#0B1A30','#17325E','#132A4F'];
  const bar = (id, rows, horizontal=true) => {
    const el=document.getElementById(id); if(!el)return;
    new Chart(el,{type:'bar',data:{labels:(rows||[]).map(x=>x.label),datasets:[{data:(rows||[]).map(x=>x.value),backgroundColor:'#1B396A',borderRadius:5,borderSkipped:false}]},options:{indexAxis:horizontal?'y':'x',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{beginAtZero:true,grid:{color:grid},ticks:{color:ink,precision:0}},y:{grid:{display:false},ticks:{color:ink}}}}});
  };
  const doughnut = (id, rows) => {
    const el=document.getElementById(id); if(!el)return;
    new Chart(el,{type:'doughnut',data:{labels:(rows||[]).map(x=>x.label),datasets:[{data:(rows||[]).map(x=>x.value),backgroundColor:palette,borderWidth:2,borderColor:'#fff'}]},options:{responsive:true,maintainAspectRatio:false,cutout:'64%',plugins:{legend:{position:'bottom',labels:{boxWidth:9,usePointStyle:true,color:ink}}}}});
  };
  const line = (id, rows) => {
    const el=document.getElementById(id); if(!el)return;
    new Chart(el,{type:'line',data:{labels:(rows||[]).map(x=>x.label),datasets:[{data:(rows||[]).map(x=>x.value),borderColor:'#1B396A',backgroundColor:'rgba(27,57,106,.10)',fill:true,tension:.3,pointRadius:4}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:ink}},y:{beginAtZero:true,grid:{color:grid},ticks:{color:ink,precision:0}}}}});
  };
  bar('careerChart',data.careers,true); doughnut('profileChart',data.profiles); doughnut('genderChart',data.genders); line('affinityChart',data.affinity);
  bar('provenanceChart',data.provenance,true); bar('schoolChart',data.schools,true); drawStackedLanguages('languageChart',data.languages); drawStackedLanguages('idiomChart',data.idioms);
}


// Vista previa RIASEC de carreras.
const careerForm = document.querySelector('.career-form');
if (careerForm) {
  const dims = ['R','I','A','S','E','C'];
  const inputs = dims.map(d => careerForm.querySelector(`[name="weight_${d}"]`));
  const codeNode = document.getElementById('careerProfileCode');
  let radar;
  const refreshCareerProfile = () => {
    const values = Object.fromEntries(dims.map((d,i)=>[d, Math.max(0,Math.min(10,Number(inputs[i]?.value||0)))]));
    const sorted=[...dims].sort((a,b)=>values[b]-values[a] || dims.indexOf(a)-dims.indexOf(b));
    if(codeNode) codeNode.textContent=sorted.slice(0,3).join('');
    const canvas=document.getElementById('careerProfileChart');
    if(canvas && typeof Chart!=='undefined') {
      if(!radar) radar=new Chart(canvas,{type:'radar',data:{labels:dims,datasets:[{label:'Perfil RIASEC',data:dims.map(d=>values[d]),borderColor:'#1B396A',backgroundColor:'rgba(27,57,106,.12)',pointBackgroundColor:'#1B396A'}]},options:{responsive:true,maintainAspectRatio:false,scales:{r:{beginAtZero:true,max:10,ticks:{stepSize:2}}},plugins:{legend:{display:false}}}});
      else { radar.data.datasets[0].data=dims.map(d=>values[d]); radar.update(); }
    }
  };
  inputs.forEach(x=>x?.addEventListener('input',refreshCareerProfile));
  document.querySelectorAll('.edit-record[data-type="careers"]').forEach(btn=>btn.addEventListener('click',()=>setTimeout(refreshCareerProfile,0)));
  refreshCareerProfile();
}


// ═══════════════════════════════════════════════════════════════════════════════
// Actualización sin recarga + tiempo real + PDF
// ═══════════════════════════════════════════════════════════════════════════════

function destroyCharts() {
  Object.values(chartInstances).forEach(c => { try { c.destroy(); } catch (_) {} });
  for (const k of Object.keys(chartInstances)) delete chartInstances[k];
}

function renderChartsFromData(payload) {
  destroyCharts();
  const ink = '#27352e';
  const grid = 'rgba(44,66,54,.08)';
  const palette = ['#1B396A','#2F6AAE','#5A8AC0','#8FA8C8','#B9C9DE','#C7D3E8','#DCE5F1','#0B1A30','#17325E','#132A4F'];
  const bar = (id, rows, horizontal = true) => {
    const el = document.getElementById(id); if (!el) return;
    chartInstances[id] = new Chart(el, {
      type: 'bar',
      data: { labels: (rows || []).map(x => x.label), datasets: [{ data: (rows || []).map(x => x.value), backgroundColor: '#1B396A', borderRadius: 5, borderSkipped: false }] },
      options: { indexAxis: horizontal ? 'y' : 'x', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, precision: 0 } }, y: { grid: { display: false }, ticks: { color: ink } } } },
    });
  };
  const doughnut = (id, rows) => {
    const el = document.getElementById(id); if (!el) return;
    chartInstances[id] = new Chart(el, {
      type: 'doughnut',
      data: { labels: (rows || []).map(x => x.label), datasets: [{ data: (rows || []).map(x => x.value), backgroundColor: palette, borderWidth: 2, borderColor: '#fff' }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '64%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 9, usePointStyle: true, color: ink } } } },
    });
  };
  const line = (id, rows) => {
    const el = document.getElementById(id); if (!el) return;
    chartInstances[id] = new Chart(el, {
      type: 'line',
      data: { labels: (rows || []).map(x => x.label), datasets: [{ data: (rows || []).map(x => x.value), borderColor: '#1B396A', backgroundColor: 'rgba(27,57,106,.10)', fill: true, tension: .3, pointRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { color: ink } }, y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, precision: 0 } } } },
    });
  };
  bar('careerChart', payload.careers, true);
  doughnut('profileChart', payload.profiles);
  doughnut('genderChart', payload.genders);
  line('affinityChart', payload.affinity);
  bar('provenanceChart', payload.provenance, true);
  bar('schoolChart', payload.schools, true);
  drawStackedLanguages('languageChart', payload.languages);
  drawStackedLanguages('idiomChart', payload.idioms);
}

function renderEvaluationRows(evaluations) {
  const tbody = document.getElementById('evaluationRows');
  if (!tbody) return;
  if (!(evaluations || []).length) {
    tbody.innerHTML = '<tr><td colspan="10" class="empty">No hay evaluaciones para los filtros seleccionados.</td></tr>';
    return;
  }
  tbody.innerHTML = evaluations.map(row => {
    const fecha = row.completed_at
      ? new Date(row.completed_at).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
      : '—';
    const open = (row.open_answers || []).length
      ? `<details class="open-answer-details"><summary>Ver ${row.open_answers.length}</summary><div class="open-answer-list">${
          row.open_answers.map(a => `<article><strong>${escapeHtml(a.career_name || '')}</strong><small>${escapeHtml(a.question_text || 'Pregunta complementaria')}</small><p>${escapeHtml(a.answer || '')}</p></article>`).join('')
        }</div></details>`
      : '—';
    return `<tr>
      <td><strong>${escapeHtml(row.municipality_name ?? 'No especificado')}</strong><small>${escapeHtml(row.state_name ?? '')}</small></td>
      <td>${escapeHtml(row.school_name ?? 'No especificada')}</td>
      <td>${escapeHtml(row.gender || '—')}</td>
      <td>${escapeHtml(row.lenguas || '—')}</td>
      <td>${escapeHtml(row.idiomas || '—')}</td>
      <td><span class="code">${escapeHtml(row.holland_code || '')}</span></td>
      <td>${escapeHtml(row.top_career_name || '')}</td>
      <td><span class="affinity">${Number(row.top_career_affinity ?? 0).toFixed(1)}%</span></td>
      <td>${fecha}</td>
      <td>${open}</td>
    </tr>`;
  }).join('');
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function updateKpis(totals) {
  const t = totals || {};
  const el = (id) => document.getElementById(id);
  if (el('kpiEvaluations')) el('kpiEvaluations').textContent = t.total_evaluations ?? 0;
  if (el('kpiEvaluationsNote')) {
    const parts = ['según filtros actuales'];
    if (t.distinct_profiles != null) parts.push(`${t.distinct_profiles} perfiles locales`);
    if (t.flat_count != null) parts.push(`${t.flat_count} poco diferenciados`);
    el('kpiEvaluationsNote').textContent = parts.join(' · ');
  }
  if (el('kpiSchools')) el('kpiSchools').textContent = t.schools ?? 0;
  if (el('kpiProfiles')) el('kpiProfiles').textContent = t.profiles ?? 0;
  if (el('kpiAffinity')) {
    el('kpiAffinity').textContent = t.average_affinity != null ? `${t.average_affinity}%` : '—';
  }
}

function currentFilterQuery() {
  const form = document.getElementById('filterForm');
  if (!form) return '';
  const params = new URLSearchParams(new FormData(form));
  // quitar vacíos
  [...params.keys()].forEach(k => { if (!params.get(k)) params.delete(k); });
  return params.toString();
}

function syncPdfLink() {
  const link = document.getElementById('downloadPdf');
  if (!link) return;
  const q = currentFilterQuery();
  link.href = q ? `/api/admin/report.pdf?${q}` : '/api/admin/report.pdf';
}

// El estado de transporte se comparte entre el refresco del dashboard y Socket.IO.
let socketConnected = false;

async function refreshDashboard(silent = false) {
  const q = currentFilterQuery();
  const url = q ? `/api/dashboard/summary?${q}` : '/api/dashboard/summary';
  try {
    if (!silent) {
      const status = document.getElementById('liveStatus');
      if (status) status.querySelector('span').textContent = 'Actualizando…';
    }
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('Error al consultar estadísticas');
    const payload = await res.json();
    updateKpis(payload.totals);
    renderChartsFromData(payload);
    renderEvaluationRows(payload.evaluations);
    syncPdfLink();
    // actualizar history sin reload
    const newUrl = q ? `/?${q}` : '/';
    if (location.search !== (q ? `?${q}` : '') && history.replaceState) {
      history.replaceState(null, '', newUrl);
    }
    const status = document.getElementById('liveStatus');
    if (status) {
      status.querySelector('span').textContent = socketConnected ? 'Tiempo real activo' : 'Datos al día (polling)';
      status.querySelector('i').style.background = socketConnected ? '#4a8b5d' : '#c9a227';
    }
  } catch (err) {
    console.error(err);
    const status = document.getElementById('liveStatus');
    if (status) {
      status.querySelector('span').textContent = 'Error de actualización';
      status.querySelector('i').style.background = '#a64343';
    }
  }
}

// Selector de fecha propio: el calendario de <input type="date"> lo dibuja el
// navegador (cuadrado, sin CSS posible). Se conserva un input date oculto con el
// valor ISO para no tocar FormData, los filtros ni el enlace del PDF.
function isoFromDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function dateFromIso(v) {
  if (!v) return null;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}
function initDatePickers() {
  document.querySelectorAll('.date-picker').forEach((root) => {
    if (root.dataset.datePickerInit) return;
    root.dataset.datePickerInit = '1';
    const button = root.querySelector('.date-button');
    const buttonText = root.querySelector('.date-button-text');
    const valueInput = root.querySelector('.date-value');
    const popup = root.querySelector('.date-popup');
    if (!button || !buttonText || !valueInput || !popup) return;
    let view = dateFromIso(valueInput.value) || new Date();
    view.setDate(1);

    const syncButton = () => {
      const selected = dateFromIso(valueInput.value);
      buttonText.textContent = selected
        ? selected.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
        : 'dd/mm/aaaa';
      button.classList.toggle('is-placeholder', !selected);
    };
    const close = () => {
      popup.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    const render = () => {
      const y = view.getFullYear();
      const m = view.getMonth();
      const title = view.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
      const first = new Date(y, m, 1);
      const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
      const selectedIso = valueInput.value;
      const todayIso = isoFromDate(new Date());
      let days = '';
      for (let i = 0; i < 42; i++) {
        const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const iso = isoFromDate(day);
        const cls = ['date-day', day.getMonth() !== m ? 'is-outside' : '', iso === todayIso ? 'is-today' : '', iso === selectedIso ? 'is-selected' : ''].filter(Boolean).join(' ');
        days += `<button type="button" class="${cls}" data-date="${iso}">${day.getDate()}</button>`;
      }
      popup.innerHTML = `
        <div class="date-head">
          <button type="button" class="date-nav" data-action="prev" aria-label="Mes anterior">&#8249;</button>
          <strong>${title}</strong>
          <button type="button" class="date-nav" data-action="next" aria-label="Mes siguiente">&#8250;</button>
        </div>
        <div class="date-weekdays"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
        <div class="date-days">${days}</div>
        <div class="date-foot">
          <button type="button" class="date-clear" data-action="clear">Borrar</button>
          <button type="button" class="date-today-btn" data-action="today">Hoy</button>
        </div>`;
    };
    const open = () => {
      document.querySelectorAll('.date-popup').forEach((p) => { p.hidden = true; });
      document.querySelectorAll('.date-button').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      view = dateFromIso(valueInput.value) || new Date();
      view.setDate(1);
      render();
      popup.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    };
    const setValue = (iso) => {
      valueInput.value = iso || '';
      syncButton();
      valueInput.dispatchEvent(new Event('change', { bubbles: true }));
    };
    button.addEventListener('click', () => (popup.hidden ? open() : close()));
    popup.addEventListener('click', (e) => {
      const dayButton = e.target.closest('[data-date]');
      if (dayButton) { setValue(dayButton.dataset.date); close(); button.focus(); return; }
      const actionButton = e.target.closest('[data-action]');
      if (!actionButton) return;
      const action = actionButton.dataset.action;
      if (action === 'prev' || action === 'next') {
        view = new Date(view.getFullYear(), view.getMonth() + (action === 'prev' ? -1 : 1), 1);
        render();
      } else if (action === 'clear') {
        setValue(''); close(); button.focus();
      } else if (action === 'today') {
        setValue(isoFromDate(new Date())); close(); button.focus();
      }
    });
    document.addEventListener('pointerdown', (e) => { if (!root.contains(e.target) && !popup.hidden) close(); });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !popup.hidden) { close(); button.focus(); }
    });
    syncButton();
  });
}
initDatePickers();

// Interceptar submit de filtros → AJAX
const filterForm = document.getElementById('filterForm');
filterForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  refreshDashboard(false);
});

document.getElementById('clearFilters')?.addEventListener('click', (e) => {
  e.preventDefault();
  filterForm?.querySelectorAll('select, input[type="date"], input[type="checkbox"]').forEach(el => {
    if (el.type === 'checkbox') el.checked = false;
    else el.value = '';
  });
  // Los selectores de fecha muestran su texto en el botón; el input oculto ya quedó vacío arriba.
  document.querySelectorAll('.date-picker').forEach((root) => {
    const text = root.querySelector('.date-button-text');
    if (text) text.textContent = 'dd/mm/aaaa';
    root.querySelector('.date-button')?.classList.add('is-placeholder');
    const popup = root.querySelector('.date-popup');
    if (popup) popup.hidden = true;
  });
  updateDashboardDependencies();
  refreshDashboard(false);
});

// PDF siempre con filtros actuales
syncPdfLink();
filterForm?.addEventListener('change', syncPdfLink);


function rebindCatalogUi() {
  // Delegación en documento: registrar una sola vez aunque se invoque tras
  // cada refresco (evita handlers duplicados y refrescos dobles).
  if (window.__catalogUiBound) return;
  window.__catalogUiBound = true;
  // Búsqueda por texto en tablas de catálogos (delegación en documento).
  document.addEventListener('input', (event) => {
    const input = event.target.closest('.catalog-search');
    if (!input) return;
    const term = input.value.trim().toLocaleLowerCase('es');
    const table = input.closest('.table-card')?.querySelector('tbody');
    table?.querySelectorAll('tr').forEach(row => {
      row.hidden = Boolean(term && !(row.dataset.search ?? row.textContent).toLocaleLowerCase('es').includes(term));
    });
  });

  // Dependencia Estado > Municipio en formularios de escuelas (delegación).
  document.addEventListener('change', (event) => {
    const select = event.target.closest('.state-select');
    if (!select) return;
    const form = select.closest('.dependent-form');
    if (!form) return;
    const municipality = form.querySelector('.municipality-select');
    if (municipality) municipality.value = '';
    const update = () => filterOptions(municipality, 'state', select.value ?? '');
    update();
  });

  // Crear / actualizar catálogo (delegación en submit).
  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('.crud-form');
    if (!form) return;
    event.preventDefault();
    if (form.dataset.busy === '1') return;
    form.dataset.busy = '1';
    const payload = Object.fromEntries(new FormData(form).entries());
    const keepAdding = form.dataset.keepAdding === '1';
    delete form.dataset.keepAdding;
    try {
      const id = form.dataset.editId;
      await api(id ? `/api/admin/catalog/${form.dataset.type}/${encodeURIComponent(id)}` : `/api/admin/catalog/${form.dataset.type}`, {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      delete form.dataset.editId;
      await refreshCatalogPanel(form.dataset.type);
      if (keepAdding) {
        // Deja el formulario listo para la siguiente variante del mismo nombre.
        const fresh = document.querySelector(`.crud-form[data-type="${form.dataset.type}"]`);
        if (fresh) {
          if (fresh.elements.kind) fresh.elements.kind.value = payload.kind ?? '';
          // Sincroniza la lista de sugerencias del Nombre con el tipo restaurado.
          fresh.elements.kind?.dispatchEvent(new Event('change', { bubbles: true }));
          if (fresh.elements.name) fresh.elements.name.value = payload.name ?? '';
          if (fresh.elements.variant) fresh.elements.variant.value = '';
          fresh.elements.variant?.focus();
        }
      }
    } catch (error) {
      alert(error.message);
    } finally {
      delete form.dataset.busy;
    }
  });

  // Editar registro (delegación en click).
  document.addEventListener('click', async (event) => {
    const btn = event.target.closest('.edit-record');
    if (!btn) return;
    const type = btn.dataset.type;
    const form = document.querySelector(`.crud-form[data-type="${type}"]`);
    if (!form) return;
    const record = JSON.parse(btn.dataset.record);
    form.dataset.editId = btn.dataset.id;
    [...form.elements].forEach(field => {
      if (!field.name || field.type === 'submit') return;
      if (record[field.name] !== undefined && record[field.name] !== null) field.value = record[field.name];
      if (field.name === 'variant' && !record.variant) field.value = '';
      if (field.name === 'active') field.value = '1';
      if (field.name.startsWith('weight_') && record.weights) field.value = record.weights[field.name.slice(-1)] ?? field.value;
    });
    if (type === 'schools') {
      const municipality = form.querySelector('.municipality-select');
      filterOptions(municipality, 'state', form.querySelector('.state-select')?.value ?? '');
      if (record.municipality_id) municipality.value = record.municipality_id;
    }
    const submit = form.querySelector('button[type="submit"]');
    if (submit) {
      if (!submit.dataset.defaultLabel) submit.dataset.defaultLabel = submit.textContent;
      submit.textContent = 'Guardar cambios';
    }
    // En edición el botón rápido crea una variante nueva; que no parezca otro «guardar».
    const variantBtn = form.querySelector('.add-another-variant');
    if (variantBtn) variantBtn.textContent = 'Guardar y crear otra variante';
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Dar de baja registro (delegación en click).
  document.addEventListener('click', async (event) => {
    const btn = event.target.closest('.delete-record');
    if (!btn) return;
    const ok = await aevumConfirm({
      title: 'Dar de baja registro',
      message: '¿Seguro que desea dar de baja este registro del catálogo?',
      hint: 'Dejará de aparecer en la app después de sincronizar. Los históricos no se eliminan.',
      confirmLabel: 'Dar de baja',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/catalog/${btn.dataset.type}/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
      await refreshCatalogPanel(btn.dataset.type);
    } catch (error) { alert(error.message); }
  });
}

// Mapea tipos de catálogo al panel correspondiente en el dashboard.
function catalogPanelType(type) {
  if (type === 'department-questions') return 'careers';
  return type;
}

// ─── Refrescar solo el panel de un catálogo sin recargar la página ────────
async function refreshCatalogPanel(type, queryParams = '') {
  const panelType = catalogPanelType(type);
  try {
    const res = await fetch(`/?${queryParams}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'text/html' },
    });
    if (!res.ok) throw new Error('No se pudo refrescar el catálogo');
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const freshPanel = doc.getElementById(`catalog-${panelType}`);
    const currentPanel = document.getElementById(`catalog-${panelType}`);
    if (freshPanel && currentPanel) {
      currentPanel.innerHTML = freshPanel.innerHTML;
    }
    // Actualizar versión de catálogos en sidebar
    const freshVer = doc.getElementById('catalogVersion');
    const currentVer = document.getElementById('catalogVersion');
    if (freshVer && currentVer) currentVer.textContent = freshVer.textContent;
    const freshBadge = doc.getElementById('pendingSuggestionsCount');
    const currentBadge = document.getElementById('pendingSuggestionsCount');
    if (freshBadge && currentBadge) currentBadge.textContent = freshBadge.textContent;
  } catch (error) {
    console.error('[AEVUM] refreshCatalogPanel', error);
    alert('No se pudo actualizar el catálogo automáticamente.');
  }
}

// Filtros de catálogos (delegación en documento).
// Al cambiar el estado en Escuelas se filtran las opciones de Municipio al instante;
// el filtrado de la tabla se aplica solo al hacer clic en "Aplicar filtros".
document.addEventListener('change', (event) => {
  const select = event.target.closest('.catalog-filter');
  if (!select) return;

  if (select.dataset.catalog === 'schools' && select.name === 'state_id') {
    const municipalitySelect = document.querySelector('.catalog-filter[data-catalog="schools"][name="municipality_id"]');
    if (!municipalitySelect) return;
    municipalitySelect.value = '';
    const value = select.value;
    municipalitySelect.querySelectorAll('option').forEach((option) => {
      if (option.value === '') {
        option.hidden = false;
      } else {
        const stateId = option.dataset.state;
        option.hidden = Boolean(value && stateId && stateId !== value);
      }
    });
  }
});

// Aplicar filtros: se arman los parámetros solo desde los selects del panel actual.
document.addEventListener('click', (event) => {
  const btn = event.target.closest('.apply-catalog-filters');
  if (!btn) return;

  const panel = btn.closest('.catalog-panel') || btn.closest('.crud-grid');
  const firstSelect = panel?.querySelector('.catalog-filter');
  const type = firstSelect?.dataset.catalog;
  if (!panel || !type) return;

  const params = new URLSearchParams();
  panel.querySelectorAll('.catalog-filter').forEach((el) => {
    if (el.value) params.set(el.name, el.value);
  });
  refreshCatalogPanel(type, params.toString());
});

// Socket.IO — tiempo real completo + polling de respaldo
(function initRealtime() {
  const status = document.getElementById('liveStatus');
  let lastEvalCount = null;
  let lastCatalogVersion = null;
  let pollTimer = null;

  function setStatus(label, color) {
    if (!status) return;
    const span = status.querySelector('span');
    const dot = status.querySelector('i');
    if (span) span.textContent = label;
    if (dot) dot.style.background = color;
  }
  function updateCatalogVersion(version) {
    if (version == null) return;
    lastCatalogVersion = Number(version);
    const el = document.getElementById('catalogVersion');
    if (el) el.textContent = `#${lastCatalogVersion}`;
  }
  function updatePendingBadge(count) {
    const el = document.getElementById('pendingSuggestionsCount');
    if (el) el.textContent = String(count ?? 0);
  }
  function showLiveToast(title, detail) {
    let toast = document.getElementById('liveToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'liveToast';
      toast.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:9999;background:#123a2a;color:#fff;padding:12px 16px;border-radius:10px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.18);max-width:320px;opacity:0;transition:opacity .25s';
      document.body.appendChild(toast);
    }
    toast.innerHTML = `<strong>${title}</strong>${detail ? `<br>${detail}` : ''}`;
    toast.style.opacity = '1';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { toast.style.opacity = '0'; }, 4500);
  }

  // Solo la última petición pinta la lista: una respuesta vieja que llegue
  // después no debe sobrescribir datos nuevos (p. ej. la variante recién llegada).
  let suggestionsRenderSeq = 0;
  async function refreshSuggestions() {
    const seq = ++suggestionsRenderSeq;
    try {
      const res = await fetch('/api/admin/suggestions', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return;
      const payload = await res.json();
      if (seq !== suggestionsRenderSeq) return;
      const list = document.getElementById('suggestionsList');
      if (!list) return;
      const rows = payload.suggestions || [];
      updatePendingBadge(rows.filter(r => r.status === 'pending').length);
      const groups = [
        { kind: 'escuela', title: 'Escuelas', icon: '🏫' },
        { kind: 'lengua', title: 'Lenguas', icon: '🗣️' },
        { kind: 'idioma', title: 'Idiomas', icon: '🌐' },
      ];
      list.innerHTML = groups.map(group => {
        const groupRows = rows.filter(row => row.kind === group.kind);
        const pending = groupRows.filter(row => row.status === 'pending').length;
        const content = groupRows.length ? groupRows.map(row => {
          const fecha = row.created_at ? new Date(row.created_at).toLocaleString('es-MX') : '';
          const actions = row.status === 'pending'
            ? `<button class="small-btn approve" data-suggestion="${row.id}" data-action="approve">Aprobar</button><button class="small-btn danger" data-suggestion="${row.id}" data-action="reject">Rechazar</button>`
            : '';
          return `<div class="suggestion-row"><div><span class="pill">${escapeHtml(row.kind || '')}</span><strong>${escapeHtml(row.name || '')}${row.variant ? ` (${escapeHtml(row.variant)})` : ''}</strong>${row.kind === 'escuela' && row.municipality_name ? `<small>${escapeHtml(row.municipality_name)}${row.state_name ? ', ' + escapeHtml(row.state_name) : ''}</small>` : ''}<small>${escapeHtml(fecha)}</small></div><div><span class="status-label ${escapeHtml(row.status || '')}">${escapeHtml(row.status || '')}</span>${actions}</div></div>`;
        }).join('') : `<p class="empty">No hay sugerencias de ${group.title.toLowerCase()}.</p>`;
        return `<div class="card suggestion-group"><div class="suggestion-group-title"><span>${group.icon}</span><div><h3>${group.title}</h3><small>${pending} pendiente(s)</small></div></div>${content}</div>`;
      }).join('');
      bindSuggestionButtons(list);
    } catch (err) {
      console.error('[AEVUM] refreshSuggestions', err);
    }
  }
  window.__aevumRefreshSuggestions = refreshSuggestions;

  async function pollLiveState() {
    try {
      const res = await fetch('/api/admin/live-state', { credentials: 'same-origin' });
      if (!res.ok) return;
      const state = await res.json();
      if (state.catalogVersion != null) {
        if (lastCatalogVersion != null && Number(state.catalogVersion) !== lastCatalogVersion) {
          showLiveToast('Catálogo actualizado', `Versión #${state.catalogVersion}`);
        }
        updateCatalogVersion(state.catalogVersion);
      }
      if (state.pendingSuggestions != null) updatePendingBadge(state.pendingSuggestions);
      const total = state.totals?.total_evaluations;
      if (total != null) {
        if (lastEvalCount != null && Number(total) > lastEvalCount) {
          if (typeof refreshDashboard === 'function') refreshDashboard(true);
          showLiveToast('Nuevas evaluaciones', `Total: ${total}`);
        }
        lastEvalCount = Number(total);
      }
      if (!socketConnected) setStatus('Datos al día (polling)', '#c9a227');
    } catch (err) {
      if (!socketConnected) setStatus('Sin conexión en vivo', '#a64343');
    }
  }
  function startPolling(ms = 20000) {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(pollLiveState, ms);
    setTimeout(pollLiveState, 1500);
  }

  if (typeof io === 'undefined') {
    setStatus('Polling activo', '#c9a227');
    startPolling(15000);
    return;
  }
  const socket = io({
    path: '/socket.io',
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });
  socket.on('connect', () => { socketConnected = true; setStatus('Tiempo real activo', '#4a8b5d'); });
  socket.on('disconnect', () => { socketConnected = false; setStatus('Reconectando…', '#c9a227'); });
  socket.on('connect_error', () => { socketConnected = false; setStatus('Socket no disponible — polling', '#c9a227'); });
  socket.on('connected', (msg) => console.log('[AEVUM]', msg?.message || 'conectado'));
  socket.on('new-evaluation', (payload) => {
    const career = payload?.top_career_name || 'Nueva evaluación';
    const school = payload?.school_name ? ` · ${payload.school_name}` : '';
    showLiveToast('Nueva evaluación', `${career}${school}`);
    if (typeof refreshDashboard === 'function') refreshDashboard(true);
    if (lastEvalCount != null) lastEvalCount += 1;
  });
  socket.on('catalog-updated', (payload) => {
    showLiveToast('Catálogo actualizado', '');
    pollLiveState();
    const type = payload?.type;
    if (type && typeof refreshCatalogPanel === 'function') {
      refreshCatalogPanel(catalogPanelType(type));
    }
  });
  socket.on('suggestion-created', (payload) => {
    showLiveToast('Nueva sugerencia', `${payload?.kind || ''} · ${payload?.name || ''}${payload?.variant ? ` (${payload.variant})` : ''}`);
    refreshSuggestions();
  });
  socket.on('suggestion-updated', (payload) => {
    const action = payload?.action === 'approve' ? 'aprobada' : 'rechazada';
    showLiveToast(`Sugerencia ${action}`, `${payload?.name || ''}${payload?.variant ? ` (${payload.variant})` : ''}`);
    refreshSuggestions();
    if (payload?.catalogChanged) pollLiveState();
  });
  startPolling(20000);
})();

// Restaurar vista si un softRefresh debió caer a reload
(function restoreView() {
  const v = sessionStorage.getItem('aevum_view');
  const c = sessionStorage.getItem('aevum_catalog_tab');
  if (v) { activateView(v); sessionStorage.removeItem('aevum_view'); }
  if (c) { activateCatalogTab(c); sessionStorage.removeItem('aevum_catalog_tab'); }
})();

// Re-render inicial guardando instancias (para poder destruirlas después)
if (typeof Chart !== 'undefined' && data && Object.keys(data).length) {
  // Los charts iniciales ya se crearon arriba; registramos referencias si existen
  ['careerChart','profileChart','genderChart','affinityChart','provenanceChart','schoolChart','languageChart','idiomChart'].forEach(id => {
    const el = document.getElementById(id);
    if (el && typeof Chart.getChart === 'function') {
      const existing = Chart.getChart(el);
      if (existing) chartInstances[id] = existing;
    }
  });
}