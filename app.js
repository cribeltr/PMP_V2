/* PMP HHHA — Sistema de gestión PMP. Prototipo funcional offline.
   El archivo maestro se LEE solamente. La fuente operativa son los datos persistidos en el navegador. */
(function () {
'use strict';

/* =================================================================
   1. CONSTANTES Y TEXTOS OFICIALES
   ================================================================= */

const CAUSALES = {
  C1: 'Imposibilidad de desocupar equipo del paciente por indicación clínica.',
  C2: 'Equipo se encuentra en servicio técnico.',
  C3: 'Equipo no operativo a la espera de repuestos o accesorios.',
  C4: 'Equipo en préstamo a otro Hospital o Institución.',
  C5: 'No disponibilidad de horas hombre del funcionario de la SEC por alta carga laboral de solicitudes de trabajo asignadas.',
  C6: 'No disponibilidad de horas hombre del servicio técnico externo.',
  C7: 'No disponibilidad de funcionario de la SEC por ausencia justificada por más de 15 días.',
  C8: 'Contingencia Hospitalaria (alerta sanitaria, accidentes múltiples, traslados de servicio, u otros).'
};
const GRUPO_A = ['C1','C5','C6','C7','C8'];
const GRUPO_B = ['C2','C3','C4'];

const ESTADOS = ['Operativo','No Operativo','Servicio Técnico','Fuera de Servicio','De Baja'];

const FAMILIAS = [
  'Monitorización hemodinámica',
  'Desfibriladores',
  'DEA',
  'Ventiladores mecánicos',
  'Máquinas de anestesia',
  'Incubadoras',
  'Diálisis'
];

const PERIODICIDAD = {
  'Monitorización hemodinámica': 'Semestral',
  'Desfibriladores': 'Semestral',
  'DEA': 'Mensual',
  'Ventiladores mecánicos': 'Semestral',
  'Máquinas de anestesia': 'Semestral',
  'Incubadoras': 'Trimestral/Semestral alternada',
  'Diálisis': 'Semestral'
};

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const MESES_ABREV = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

const RUTAS_CORRECTIVO = {
  A: ['Solicitud','Diagnóstico','Reparación'],
  B: ['Solicitud','Diagnóstico','Compra','Envío','Recepción','Reparación'],
  C: ['Solicitud','Diagnóstico','Envío','Compra','Recepción','Reparación']
};

/* =================================================================
   2. UTILIDADES
   ================================================================= */

const $  = (q, ctx=document) => ctx.querySelector(q);
const $$ = (q, ctx=document) => Array.from(ctx.querySelectorAll(q));
const el = (tag, attrs={}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k === 'style') Object.assign(e.style, attrs[k]);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else if (k === 'html') e.innerHTML = attrs[k];
    else e.setAttribute(k, attrs[k]);
  }
  for (const k of kids) {
    if (k == null) continue;
    if (typeof k === 'string') e.appendChild(document.createTextNode(k));
    else e.appendChild(k);
  }
  return e;
};
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const nowIso = () => new Date().toISOString();
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('es-CL', { year: 'numeric', month: '2-digit', day: '2-digit' });
};
const fmtDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleString('es-CL', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
};
const slug = (s) => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-');
const normStr = (s) => String(s ?? '').trim();
const lower = (s) => normStr(s).toLowerCase();
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t=setTimeout(()=>fn(...a), ms); }; }

function toast(msg, kind='info') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show';
  clearTimeout(toast._t);
  toast._t = setTimeout(()=> t.classList.remove('show'), 2400);
}

function confirmAsync(message, opts={}) {
  return new Promise(resolve => {
    openModal(opts.title || 'Confirmar', el('div', {}, message), [
      { label: 'Cancelar', onClick: () => { closeModal(); resolve(false); } },
      { label: opts.okLabel || 'Confirmar', primary: opts.danger ? false : true, danger: opts.danger, onClick: () => { closeModal(); resolve(true); } }
    ]);
  });
}

function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=> URL.revokeObjectURL(url), 1000);
  rec.log('archivo_descargado', { filename });
}

function downloadCSV(rows, filename) {
  const csv = rows.map(r => r.map(c => {
    const s = c == null ? '' : String(c);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
  }).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=> URL.revokeObjectURL(url), 1000);
  rec.log('archivo_descargado', { filename });
}

/* =================================================================
   3. ESTADO Y PERSISTENCIA
   ================================================================= */

const STATE_KEY = 'pmp_state_v1';

const state = {
  meta: { maestroNombre: null, maestroCargadoEn: null, anio: new Date().getFullYear(), version: 1 },
  equipos: {},          // id -> equipo
  registros: {},        // id -> registro MP
  eventos: [],          // eventos timeline globales (también referencian equipoId)
  correctivos: {},      // id -> ciclo
  pendientes: {},       // id -> pendiente
  asignaciones: {},     // 'YYYY-MM' -> { generadoEn, cargadoEn, filas: [{equipoId, responsable}] }
  tecnicos: [],         // [{id, nombre, activo}]
  contactos: {},        // servicio -> {supervisor, encargado, jefe, notas}
  servicios: []         // lista derivada de equipos
};

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    Object.assign(state, data);
  } catch (e) {
    console.error('Error cargando estado', e);
  }
}

function saveStateSync() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error(e);
    toast('Error guardando estado local: ' + e.message);
  }
}
const saveState = debounce(saveStateSync, 200);
window.addEventListener('beforeunload', saveStateSync);
window.addEventListener('visibilitychange', () => { if (document.hidden) saveStateSync(); });

function wipeState() {
  localStorage.removeItem(STATE_KEY);
  for (const k in state) {
    if (Array.isArray(state[k])) state[k].length = 0;
    else if (typeof state[k] === 'object') Object.keys(state[k]).forEach(x => delete state[k][x]);
  }
  state.meta = { maestroNombre: null, maestroCargadoEn: null, anio: new Date().getFullYear(), version: 1 };
}

/* =================================================================
   4. PARSEO DEL ARCHIVO MAESTRO
   ================================================================= */

const HEADER_RE = {
  carpeta:        /^n[°º]?\.?\s*(de\s+)?carpeta\b|^carpeta\b/i,
  inventario:     /\binventario\b/i,
  serie:          /\bn[°º]?\.?\s*(de\s+)?serie\b|\bserie\b/i,
  familia:        /\bfamilia\b|\btipo\s*equipo\b|^equipo\b/i,
  servicio:       /\bservicio\s*cl[ií]nico\b|\bservicio\b/i,
  unidad:         /\bunidad\b/i,
  ubicacion:      /\bubicaci[oó]n\b|\blocal\b/i,
  marca:          /\bmarca\b/i,
  modelo:         /\bmodelo\b/i,
  anioAdq:        /\ba[nñ]o\s*adq/i,
  anioInst:       /\ba[nñ]o\s*inst/i,
  anio:           /\ba[nñ]o\b/i,
  procedencia:    /\bprocedencia\b/i,
  vidaUtil:       /\bvida\s*[uú]til/i,
  clasificacion:  /\bclasificaci[oó]n\b|\bgrupo\b/i,
  frecuencia:     /\bfrecuencia\b|\bperiodicidad\b/i,
  modalidad:      /\bmodalidad\b|\binterna\b|\bexterna\b/i,
  observaciones:  /\bobservaci/i,
  responsableMP:  /\bresponsable\s*mp\b/i // R1: se ignora
};

function findHeaderRow(rows, maxScan=15) {
  // Devuelve { rowIdx, map: {key: colIdx, ...}, monthCols: {1..12: colIdx} }
  let best = null;
  const monthRe = MESES.map((m,i) => ({ idx: i+1, re: new RegExp('^\\s*('+m+'|'+MESES_ABREV[i]+')\\s*$', 'i') }));
  for (let r = 0; r < Math.min(rows.length, maxScan); r++) {
    const row = rows[r] || [];
    const map = {};
    const monthCols = {};
    let matches = 0;
    for (let c = 0; c < row.length; c++) {
      const v = normStr(row[c]);
      if (!v) continue;
      for (const k in HEADER_RE) {
        if (HEADER_RE[k].test(v) && !(k in map)) {
          map[k] = c; matches++;
        }
      }
      for (const m of monthRe) {
        if (m.re.test(v) && !(m.idx in monthCols)) {
          monthCols[m.idx] = c; matches++;
        }
      }
    }
    if (matches > (best ? best.matches : 0)) best = { rowIdx: r, map, monthCols, matches };
  }
  return best;
}

function isEmptyOrDisponible(v) {
  if (v == null) return true;
  const s = String(v).trim().toLowerCase();
  return !s || s === '-' || s === 'disponible' || s === 's/n' || s === 'sn' || s === 'na';
}

function isSlotRow(eq) {
  // R3: serie real válida → NO slot
  const serieValida = !isEmptyOrDisponible(eq.serie);
  const invValido = !isEmptyOrDisponible(eq.inventario);
  if (serieValida) return false; // R3
  if (invValido) return false;
  // ambos vacíos → slot
  return true;
}

function normCode(v) {
  if (v == null) return null;
  const s = String(v).trim().toUpperCase().replace(/\s+/g,'');
  if (!s) return null;
  if (s === 'X' || s === 'R' || s === 'RA' || s === 'PM' || s === 'SI' || s === 'FS' || s === 'BAJA') return s;
  if (/^C[1-8]$/.test(s)) return s;
  return null; // ignorar otros valores
}

async function loadMaestroFromFile(file) {
  toast('Procesando archivo maestro...');
  const buf = await file.arrayBuffer();
  let wb;
  try {
    wb = await XLSXLite.parseXlsx(buf);
  } catch (e) {
    alert('No se pudo leer el archivo .xlsx: ' + e.message);
    return;
  }

  // Buscar hojas
  const sheetNames = Object.keys(wb.sheets);
  const pmpName = sheetNames.find(n => /pmp/i.test(n) && !/registro/i.test(n));
  const regName = sheetNames.find(n => /registro/i.test(n) && /mp/i.test(n));
  if (!pmpName) {
    alert('No se encontró la hoja PMP_2026. Hojas disponibles:\n' + sheetNames.join('\n'));
    return;
  }
  const sheetPmp = wb.sheets[pmpName];
  const sheetReg = regName ? wb.sheets[regName] : null;

  const hPmp = findHeaderRow(sheetPmp);
  if (!hPmp || !hPmp.map.familia && !hPmp.map.serie && !hPmp.map.carpeta) {
    alert('No se pudo identificar las columnas del archivo maestro. Revisa los encabezados.');
    return;
  }

  // Construir índice de equipos desde PMP
  const equiposNuevos = []; // {datos, key}
  for (let r = hPmp.rowIdx + 1; r < sheetPmp.length; r++) {
    const row = sheetPmp[r] || [];
    const m = hPmp.map;
    const eq = {
      carpeta:       normStr(row[m.carpeta]),
      inventario:    normStr(row[m.inventario]),
      serie:         normStr(row[m.serie]),
      familia:       normStr(row[m.familia]),
      servicio:      normStr(row[m.servicio]),
      unidad:        normStr(row[m.unidad]),
      ubicacion:     normStr(row[m.ubicacion]),
      marca:         normStr(row[m.marca]),
      modelo:        normStr(row[m.modelo]),
      anioAdq:       normStr(row[m.anioAdq] ?? row[m.anio]),
      anioInst:      normStr(row[m.anioInst]),
      procedencia:   normStr(row[m.procedencia]),
      vidaUtil:      normStr(row[m.vidaUtil]),
      clasificacion: normStr(row[m.clasificacion]),
      frecuencia:    normStr(row[m.frecuencia]),
      modalidad:     normStr(row[m.modalidad]),
      observaciones: normStr(row[m.observaciones])
    };
    // R1: responsableMP ignorado a propósito

    // Saltar filas completamente vacías
    const hasContent = ['carpeta','inventario','serie','familia','servicio','marca','modelo'].some(k => !!eq[k]);
    if (!hasContent) continue;

    eq.isSlot = isSlotRow(eq);
    // grilla programada (X, R, RA, PM)
    eq.gridProgramada = {};
    for (let mes = 1; mes <= 12; mes++) {
      const col = hPmp.monthCols[mes];
      if (col == null) continue;
      const code = normCode(row[col]);
      if (code) eq.gridProgramada[mes] = code;
    }
    equiposNuevos.push(eq);
  }

  // Procesar Registro_MP si existe
  const hReg = sheetReg ? findHeaderRow(sheetReg) : null;
  const ejecutados = new Map(); // key -> {mes -> code}
  if (sheetReg && hReg) {
    for (let r = hReg.rowIdx + 1; r < sheetReg.length; r++) {
      const row = sheetReg[r] || [];
      const m = hReg.map;
      const serie = normStr(row[m.serie]);
      const inv = normStr(row[m.inventario]);
      const carp = normStr(row[m.carpeta]);
      const key = serie || inv || carp;
      if (!key) continue;
      const ejec = {};
      for (let mes = 1; mes <= 12; mes++) {
        const col = hReg.monthCols[mes];
        if (col == null) continue;
        const code = normCode(row[col]);
        if (code) ejec[mes] = code;
      }
      ejecutados.set(key, ejec);
    }
  }

  // ¿Estado vacío? aplicar directo. Si no, mostrar resumen de diferencias.
  const haveData = Object.keys(state.equipos).length > 0;
  if (!haveData) {
    aplicarMaestro(equiposNuevos, ejecutados);
    state.meta.maestroNombre = file.name;
    state.meta.maestroCargadoEn = nowIso();
    saveState();
    rec.log('maestro_cargado', { file: file.name, equipos: equiposNuevos.length });
    toast('Maestro cargado: ' + equiposNuevos.length + ' equipos (incluye slots)');
    route('#/inventario');
  } else {
    const diff = computeDiff(equiposNuevos, ejecutados);
    showDiffModal(diff, equiposNuevos, ejecutados, file.name);
  }
}

function keyOfEquipo(eq) {
  // R11: serie es primario, inventario secundario.
  if (!isEmptyOrDisponible(eq.serie)) return 'S:' + lower(eq.serie);
  if (!isEmptyOrDisponible(eq.inventario)) return 'I:' + lower(eq.inventario);
  if (eq.carpeta) return 'C:' + lower(eq.carpeta);
  return null;
}

function aplicarMaestro(equiposNuevos, ejecutados) {
  for (const eq of equiposNuevos) {
    const key = keyOfEquipo(eq) || ('K:' + uid());
    let existente = Object.values(state.equipos).find(e => e._key === key);
    if (!existente) {
      const id = uid();
      state.equipos[id] = {
        id, _key: key,
        ...eq,
        estado: eq.isSlot ? 'Slot' : 'Operativo',
        gridEjecutada: {},
        historial: []
      };
      existente = state.equipos[id];
      addEvent(existente.id, 'incorporacion', eq.isSlot ? 'Slot incorporado al parque' : 'Equipo incorporado al parque');
    } else {
      // R7: actualizar identificación y programación, preservar historial, eventos, ciclos, pendientes.
      const id = existente.id;
      const histo = existente.historial;
      const grilEj = existente.gridEjecutada;
      const estado = existente.estado;
      Object.assign(existente, eq, { id, _key: key, historial: histo, gridEjecutada: grilEj, estado });
    }
    // Importar ejecuciones desde Registro_MP si vienen
    const ekey = keyOfEquipo(eq);
    if (ekey && ejecutados.has(ekey.slice(2)) === false) {
      // intenta diferentes claves
    }
    // try serie, inventario, carpeta
    const candidates = [eq.serie, eq.inventario, eq.carpeta].filter(x => !isEmptyOrDisponible(x));
    let ejec = null;
    for (const c of candidates) {
      if (ejecutados.has(c)) { ejec = ejecutados.get(c); break; }
    }
    if (ejec) {
      for (const mes in ejec) {
        const code = ejec[mes];
        existente.gridEjecutada[mes] = code;
        // Solo importar SI o C1..C8 al historial. BAJA/FS quedan solo en la grilla.
        const importable = code === 'SI' || /^C[1-8]$/.test(code);
        if (!importable) continue;
        // Si no existe ya un registro manual para ese mes, importarlo
        const yaTiene = existente.historial.some(rid => {
          const r = state.registros[rid];
          return r && +r.mesContable === +mes && r.anio === state.meta.anio;
        });
        if (!yaTiene) {
          const r = {
            id: uid(),
            equipoId: existente.id,
            fechaReal: null,
            mesContable: +mes,
            anio: state.meta.anio,
            resultado: code, // SI o C1..C8 o FS o BAJA
            ejecutor: null,
            observaciones: '(Importado desde Registro_MP)',
            estadoFinal: code === 'SI' ? 'Operativo' : null,
            origen: 'importado',
            createdAt: nowIso()
          };
          state.registros[r.id] = r;
          existente.historial.push(r.id);
        }
      }
    }
  }
  // Recalcular lista de servicios
  recalcServicios();
  recalcEstadoTodos();
}

function recalcServicios() {
  const set = new Set();
  for (const id in state.equipos) {
    const s = state.equipos[id].servicio;
    if (s) set.add(s);
  }
  state.servicios = Array.from(set).sort();
  // contactos: asegurar entradas
  for (const s of state.servicios) {
    if (!state.contactos[s]) state.contactos[s] = { supervisor:{}, encargado:{}, jefe:{}, notas:'' };
  }
}

function recalcEstadoTodos() {
  // Mantiene estados, no toca slots
  for (const id in state.equipos) {
    const eq = state.equipos[id];
    if (eq.isSlot) eq.estado = 'Slot';
  }
}

function computeDiff(equiposNuevos, ejecutados) {
  // 4 categorías
  const newKeys = new Set(equiposNuevos.map(e => keyOfEquipo(e)).filter(Boolean));
  const ausentes = [];
  for (const id in state.equipos) {
    const eq = state.equipos[id];
    if (eq.isSlot) continue; // slots se ignoran en detección
    if (!newKeys.has(eq._key)) ausentes.push(eq);
  }
  const nuevos = [];
  const cambiosGrilla = [];
  const cambiosDatos = [];
  for (const eq of equiposNuevos) {
    const k = keyOfEquipo(eq);
    if (!k) continue;
    const exist = Object.values(state.equipos).find(e => e._key === k);
    if (!exist) { nuevos.push(eq); continue; }
    // cambios en datos
    const camposCheck = ['servicio','unidad','ubicacion','marca','modelo','frecuencia'];
    const cambios = [];
    for (const c of camposCheck) {
      if (normStr(exist[c]) !== normStr(eq[c])) cambios.push({campo: c, antes: exist[c], despues: eq[c]});
    }
    if (cambios.length) cambiosDatos.push({equipo: exist, cambios});
    // cambios en grilla (ignorar R, RA, PM generados por sistema)
    const cg = [];
    for (let m = 1; m <= 12; m++) {
      const antes = exist.gridProgramada[m] || null;
      const desp = eq.gridProgramada[m] || null;
      if (antes !== desp) {
        // si el cambio es uno de R/RA/PM y antes era X (auto-gen) lo omitimos como ruido
        cg.push({ mes: m, antes, despues: desp });
      }
    }
    if (cg.length) cambiosGrilla.push({equipo: exist, cambios: cg});
  }
  return { ausentes, nuevos, cambiosGrilla, cambiosDatos };
}

function showDiffModal(diff, equiposNuevos, ejecutados, fileName) {
  const body = el('div');
  const cats = [
    { label: 'Equipos ausentes', items: diff.ausentes, render: e => `${e.familia||'?'} · ${e.marca||''} ${e.modelo||''} · Serie ${e.serie||'—'} (carpeta ${e.carpeta||'—'})` },
    { label: 'Equipos nuevos', items: diff.nuevos, render: e => `${e.familia||'?'} · ${e.marca||''} ${e.modelo||''} · Serie ${e.serie||'—'}` },
    { label: 'Cambios en la grilla', items: diff.cambiosGrilla, render: c => `${c.equipo.familia} · ${c.equipo.serie||c.equipo.carpeta}: ${c.cambios.map(x => MESES_ABREV[x.mes-1]+' '+(x.antes||'∅')+'→'+(x.despues||'∅')).join(', ')}` },
    { label: 'Cambios en datos del equipo', items: diff.cambiosDatos, render: c => `${c.equipo.familia} · ${c.equipo.serie||c.equipo.carpeta}: ${c.cambios.map(x => x.campo+': '+(x.antes||'∅')+'→'+(x.despues||'∅')).join(', ')}` }
  ];
  for (const c of cats) {
    const div = el('div', {class:'panel'});
    div.appendChild(el('h3', {}, c.label + ' (' + c.items.length + ')'));
    if (!c.items.length) div.appendChild(el('div', {class:'muted'}, 'Sin cambios'));
    else {
      const list = el('ul', { class: 'scroll-y', style: {maxHeight: '180px', margin: 0, paddingLeft: '18px'} });
      for (const it of c.items.slice(0, 50)) list.appendChild(el('li', {}, c.render(it)));
      if (c.items.length > 50) list.appendChild(el('li', {class:'muted'}, '...y ' + (c.items.length - 50) + ' más'));
      div.appendChild(list);
    }
    body.appendChild(div);
  }
  body.appendChild(el('div', {class:'alert info'}, 'Si aplicas los cambios se preservan íntegramente: historial de mantenciones, eventos, ciclos correctivos y pendientes (R7).'));
  openModal('Diferencias detectadas en el archivo maestro', body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: 'Aplicar todos los cambios', primary: true, onClick: () => {
        aplicarMaestro(equiposNuevos, ejecutados);
        state.meta.maestroNombre = fileName;
        state.meta.maestroCargadoEn = nowIso();
        addGlobalEvent('maestro_actualizado', `Archivo maestro actualizado (${fileName}). Cambios: ${diff.ausentes.length} ausentes, ${diff.nuevos.length} nuevos, ${diff.cambiosGrilla.length} grilla, ${diff.cambiosDatos.length} datos.`);
        saveState();
        closeModal();
        toast('Cambios aplicados.');
        renderRoute();
      }}
  ]);
}

/* =================================================================
   5. EVENTOS / TIMELINE
   ================================================================= */

function addEvent(equipoId, tipo, descripcion, payload) {
  const evt = { id: uid(), ts: nowIso(), equipoId, tipo, descripcion: descripcion || '', payload: payload || null };
  state.eventos.push(evt);
  saveState();
  return evt;
}
function addGlobalEvent(tipo, descripcion, payload) {
  const evt = { id: uid(), ts: nowIso(), equipoId: null, tipo, descripcion, payload: payload || null };
  state.eventos.push(evt);
  saveState();
  return evt;
}

/* =================================================================
   6. REGLA DE 30 DÍAS (R5) y ALERTAS
   ================================================================= */

function ultimoEventoMP(equipoId) {
  // último registro MP ordenado por mes contable
  const ids = (state.equipos[equipoId] || {}).historial || [];
  let ult = null;
  for (const rid of ids) {
    const r = state.registros[rid];
    if (!r) continue;
    if (!ult || (r.anio > ult.anio) || (r.anio === ult.anio && r.mesContable > ult.mesContable)) ult = r;
  }
  return ult;
}

function alerta30(equipoId) {
  // Tres condiciones simultáneas (punto 9.3)
  const ult = ultimoEventoMP(equipoId);
  if (!ult) return null;
  if (!GRUPO_A.includes(ult.resultado)) return null;
  // último día del mes en que se registró la causal
  const finDeMes = new Date(ult.anio, ult.mesContable, 0); // último día del mes
  const dias = Math.floor((Date.now() - finDeMes.getTime()) / (1000*60*60*24));
  if (dias <= 30) return null;
  // verificar que no hay acción posterior: nueva MP, nueva causal, ciclo correctivo abierto/cerrado, baja, retiro
  const eventosPost = state.eventos.filter(e => e.equipoId === equipoId && new Date(e.ts) > finDeMes && e.id !== ult.id);
  // Si hay ciclos correctivos abiertos o cerrados después del fin de mes, hay gestión
  const corrPost = Object.values(state.correctivos).filter(c => c.equipoId === equipoId && new Date(c.abiertoEn) > finDeMes);
  // Otra MP/causal posterior
  const otraMP = (state.equipos[equipoId].historial||[]).map(id => state.registros[id]).some(r => r && r.id !== ult.id && new Date(r.createdAt) > finDeMes);
  if (eventosPost.some(e => ['baja','retiro_seguridad'].includes(e.tipo)) || corrPost.length || otraMP) return null;
  return { causal: ult.resultado, dias, registroId: ult.id, fechaFinMes: finDeMes.toISOString() };
}

/* =================================================================
   7. GRABACIÓN DE SESIÓN (Punto 20)
   ================================================================= */

const rec = {
  active: false,
  events: [],
  startedAt: null,
  lastMouseLog: 0,
  start() {
    this.active = true;
    this.events = [];
    this.startedAt = nowIso();
    this.log('rec_inicio', {});
    $('#btnRec').classList.add('active');
    $('#btnRec').textContent = '■ Detener';
    toast('Grabación iniciada');
  },
  async stop() {
    this.log('rec_fin', {});
    this.active = false;
    const ts = new Date().toISOString().replace(/[:.]/g,'-');
    const session = {
      iniciadaEn: this.startedAt,
      detenidaEn: nowIso(),
      sistema: 'PMP HHHA — Prototipo v1',
      eventos: this.events
    };
    downloadJSON(session, `pmp-sesion-${ts}.json`);
    downloadJSON(snapshotState(), `pmp-respaldo-${ts}.json`);
    $('#btnRec').classList.remove('active');
    $('#btnRec').textContent = '● REC';
    toast('Grabación detenida. Se descargan dos archivos.');
  },
  log(tipo, payload) {
    if (!this.active && tipo !== 'rec_inicio' && tipo !== 'rec_fin') return;
    const sanitized = sanitizePayload(payload);
    this.events.push({ ts: nowIso(), tipo, payload: sanitized });
  }
};

function sanitizePayload(p) {
  // Redacta folios SIGEM, RUTs y trunca textos largos
  if (!p) return p;
  if (typeof p === 'string') return redactString(p);
  if (Array.isArray(p)) return p.map(sanitizePayload);
  if (typeof p === 'object') {
    const out = {};
    for (const k in p) {
      const v = p[k];
      if (/folio|sigem|rut|paciente/i.test(k)) out[k] = '[REDACTADO]';
      else out[k] = sanitizePayload(v);
    }
    return out;
  }
  return p;
}
function redactString(s) {
  if (s.length > 120) return s.slice(0, 120) + '… [TRUNCADO]';
  return s;
}

document.addEventListener('click', (e) => {
  if (!rec.active) return;
  const t = e.target.closest('[data-recid], button, a, [data-route]');
  if (!t) return;
  const label = (t.dataset.recid) || t.textContent?.trim().slice(0,40) || t.tagName;
  rec.log('click', { elemento: label, ruta: location.hash });
}, true);

document.addEventListener('mousemove', (e) => {
  if (!rec.active) return;
  const now = Date.now();
  if (now - rec.lastMouseLog < 300) return; // throttle
  rec.lastMouseLog = now;
  rec.log('mouse', { x: e.clientX, y: e.clientY });
});

window.addEventListener('hashchange', () => {
  rec.log('navegacion', { ruta: location.hash });
});

function snapshotState() {
  return JSON.parse(JSON.stringify(state));
}

/* =================================================================
   8. MODAL
   ================================================================= */

function openModal(title, bodyNode, footerButtons=[]) {
  $('#modal-title').textContent = title;
  const body = $('#modal-body');
  body.innerHTML = '';
  if (typeof bodyNode === 'string') body.textContent = bodyNode;
  else body.appendChild(bodyNode);
  const footer = $('#modal-footer');
  footer.innerHTML = '';
  for (const b of footerButtons) {
    const btn = el('button', { class: (b.primary ? 'primary' : '') + (b.danger ? ' danger' : ''), onclick: b.onClick }, b.label);
    footer.appendChild(btn);
  }
  $('#modal-backdrop').classList.remove('hidden');
  rec.log('modal_abierto', { titulo: title });
}
function closeModal() {
  $('#modal-backdrop').classList.add('hidden');
  rec.log('modal_cerrado', {});
}
$('#modal-close').addEventListener('click', closeModal);

/* =================================================================
   9. VISTAS
   ================================================================= */

function renderEmpty() {
  return el('div', {class:'empty'},
    el('h1', {}, 'PMP HHHA — Sistema de Gestión'),
    el('p', {}, 'Carga el archivo maestro institucional (.xlsx) para comenzar.'),
    el('p', {}, el('button', {class:'primary', onclick: () => $('#filePickerMaster').click()}, 'Cargar archivo maestro'))
  );
}

/* ---- Inventario ---- */
const invFilters = { q: '', familia: '', servicio: '', estado: '', mes: '', soloAlerta: false, soloSlots: false };

function renderInventario() {
  const root = el('div');
  const equipos = Object.values(state.equipos);
  if (!equipos.length) return renderEmpty();

  // filtros
  const filtros = el('div', { class:'panel' });
  filtros.appendChild(el('h2', {}, 'Inventario · ' + equipos.length + ' filas (' + equipos.filter(e=>!e.isSlot).length + ' equipos activos, ' + equipos.filter(e=>e.isSlot).length + ' slots)'));
  const fila = el('div', { class:'filters' });
  fila.appendChild(el('input', { type:'text', placeholder:'Buscar serie, inventario, carpeta, marca, modelo…', value: invFilters.q, oninput: (e) => { invFilters.q = e.target.value; refreshTabla(); } }));
  const selFam = el('select', { onchange: (e) => { invFilters.familia = e.target.value; refreshTabla(); } });
  selFam.appendChild(el('option', {value:''}, 'Todas las familias'));
  for (const f of FAMILIAS) selFam.appendChild(el('option', {value:f}, f));
  // añadir familias detectadas no listadas
  const famsDetectadas = Array.from(new Set(equipos.map(e=>e.familia).filter(Boolean)));
  for (const f of famsDetectadas) if (!FAMILIAS.includes(f)) selFam.appendChild(el('option', {value:f}, f));
  if (invFilters.familia) selFam.value = invFilters.familia;
  fila.appendChild(selFam);

  const selSrv = el('select', { onchange: (e) => { invFilters.servicio = e.target.value; refreshTabla(); } });
  selSrv.appendChild(el('option', {value:''}, 'Todos los servicios'));
  for (const s of state.servicios) selSrv.appendChild(el('option', {value:s}, s));
  if (invFilters.servicio) selSrv.value = invFilters.servicio;
  fila.appendChild(selSrv);

  const selEst = el('select', { onchange: (e) => { invFilters.estado = e.target.value; refreshTabla(); } });
  selEst.appendChild(el('option', {value:''}, 'Cualquier estado'));
  for (const s of ESTADOS) selEst.appendChild(el('option', {value:s}, s));
  if (invFilters.estado) selEst.value = invFilters.estado;
  fila.appendChild(selEst);

  const selMes = el('select', { onchange: (e) => { invFilters.mes = e.target.value; refreshTabla(); } });
  selMes.appendChild(el('option', {value:''}, 'Cualquier mes'));
  for (let i = 1; i <= 12; i++) selMes.appendChild(el('option', {value:i}, MESES[i-1]));
  if (invFilters.mes) selMes.value = invFilters.mes;
  fila.appendChild(selMes);

  const lblAlerta = el('label', {class:'flex'}, el('input', { type:'checkbox', checked: invFilters.soloAlerta ? 'checked' : null, onchange: (e) => { invFilters.soloAlerta = e.target.checked; refreshTabla(); }}), ' Con alerta 30 días');
  fila.appendChild(lblAlerta);
  const lblSlot = el('label', {class:'flex'}, el('input', { type:'checkbox', checked: invFilters.soloSlots ? 'checked' : null, onchange: (e) => { invFilters.soloSlots = e.target.checked; refreshTabla(); }}), ' Solo slots');
  fila.appendChild(lblSlot);
  filtros.appendChild(fila);
  root.appendChild(filtros);

  const tablaWrap = el('div', { class:'panel', style: {padding: 0} });
  const tabla = el('table');
  tabla.appendChild(el('thead', {}, el('tr', {},
    el('th',{},'Carpeta'),
    el('th',{},'Familia'),
    el('th',{},'Servicio'),
    el('th',{},'Marca / Modelo'),
    el('th',{},'Serie / Inventario'),
    el('th',{},'Estado'),
    el('th',{},'Alertas')
  )));
  const tbody = el('tbody');
  tabla.appendChild(tbody);
  tablaWrap.appendChild(tabla);
  root.appendChild(tablaWrap);

  function refreshTabla() {
    rec.log('filtro_inventario', { ...invFilters });
    tbody.innerHTML = '';
    const q = lower(invFilters.q);
    const filt = equipos.filter(e => {
      if (invFilters.familia && e.familia !== invFilters.familia) return false;
      if (invFilters.servicio && e.servicio !== invFilters.servicio) return false;
      if (invFilters.estado && e.estado !== invFilters.estado) return false;
      if (invFilters.mes) {
        const m = +invFilters.mes;
        if (!e.gridProgramada[m] && !e.gridEjecutada[m]) return false;
      }
      if (invFilters.soloSlots && !e.isSlot) return false;
      if (!invFilters.soloSlots && false) {} // permite mostrar slots por defecto
      if (invFilters.soloAlerta && !alerta30(e.id)) return false;
      if (q) {
        const blob = lower([e.carpeta, e.serie, e.inventario, e.marca, e.modelo, e.familia, e.servicio, e.unidad].join(' '));
        if (!blob.includes(q)) return false;
      }
      return true;
    });
    // mostrar slots después de activos por defecto, mantener orden estable
    filt.sort((a,b) => {
      if (a.isSlot !== b.isSlot) return a.isSlot ? 1 : -1;
      return String(a.carpeta).localeCompare(String(b.carpeta));
    });
    // render máximo razonable
    const MAX = 1500;
    const slice = filt.slice(0, MAX);
    for (const e of slice) {
      const alert = alerta30(e.id);
      const tr = el('tr', { class: e.isSlot ? 'slot' : '', onclick: () => { location.hash = '#/equipo/' + e.id; } });
      tr.appendChild(el('td', {}, e.carpeta || '—'));
      tr.appendChild(el('td', {}, e.familia || '—'));
      tr.appendChild(el('td', {}, e.servicio || '—'));
      tr.appendChild(el('td', {}, [e.marca, e.modelo].filter(Boolean).join(' ') || '—'));
      tr.appendChild(el('td', {}, (e.serie || e.inventario) || '—'));
      const estTd = el('td');
      if (e.isSlot) estTd.appendChild(el('span', {class:'badge slot'}, 'Slot'));
      else estTd.appendChild(el('span', {class:'badge ' + slug(e.estado)}, e.estado));
      tr.appendChild(estTd);
      const alTd = el('td');
      if (alert) alTd.appendChild(el('span', {class:'badge no-operativo'}, 'Alerta '+alert.causal+' · '+alert.dias+' días'));
      const ciclo = Object.values(state.correctivos).find(c => c.equipoId === e.id && c.estado === 'abierto');
      if (ciclo) alTd.appendChild(el('span', {class:'badge servicio-tecnico'}, 'Correctivo abierto'));
      tr.appendChild(alTd);
      tbody.appendChild(tr);
    }
    if (filt.length > MAX) tbody.appendChild(el('tr', {}, el('td', {colspan:7, class:'muted'}, 'Mostrando primeros ' + MAX + ' de ' + filt.length + ' resultados.')));
    if (!slice.length) tbody.appendChild(el('tr', {}, el('td', {colspan:7, class:'muted'}, 'Sin resultados.')));
  }
  refreshTabla();
  return root;
}

/* ---- Ficha equipo ---- */
function renderEquipo(id) {
  const eq = state.equipos[id];
  if (!eq) return el('div', { class:'empty' }, el('h1', {}, 'Equipo no encontrado'));
  const root = el('div');

  // cabecera
  const head = el('div', { class: 'panel' });
  head.appendChild(el('h2', {}, (eq.familia || 'Equipo') + ' · ' + (eq.marca || '') + ' ' + (eq.modelo || '')));
  const kv = el('div', { class: 'row' });
  function infoKV(label, value) { return el('div', {style:{minWidth:'160px'}}, el('div',{class:'muted', style:{fontSize:'11px'}}, label), el('div', {}, value || '—')); }
  kv.appendChild(infoKV('Carpeta', eq.carpeta));
  kv.appendChild(infoKV('Serie', eq.serie));
  kv.appendChild(infoKV('Inventario', eq.inventario));
  kv.appendChild(infoKV('Servicio', eq.servicio));
  kv.appendChild(infoKV('Unidad', eq.unidad));
  kv.appendChild(infoKV('Ubicación', eq.ubicacion));
  kv.appendChild(infoKV('Año adq.', eq.anioAdq));
  kv.appendChild(infoKV('Procedencia', eq.procedencia));
  kv.appendChild(infoKV('Vida útil', eq.vidaUtil));
  kv.appendChild(infoKV('Clasificación', eq.clasificacion));
  kv.appendChild(infoKV('Frecuencia', eq.frecuencia || PERIODICIDAD[eq.familia]));
  kv.appendChild(infoKV('Modalidad', eq.modalidad));
  const estado = el('div', {style:{minWidth:'160px'}}, el('div',{class:'muted', style:{fontSize:'11px'}}, 'Estado'), el('span', {class:'badge ' + (eq.isSlot ? 'slot' : slug(eq.estado))}, eq.isSlot ? 'Slot disponible' : eq.estado));
  kv.appendChild(estado);
  // Responsable del mes
  const mesActual = new Date().getMonth() + 1;
  const asgKey = state.meta.anio + '-' + String(mesActual).padStart(2,'0');
  const asig = state.asignaciones[asgKey];
  let respMes = '—';
  if (asig) {
    const fila = asig.filas.find(f => f.equipoId === eq.id);
    if (fila && fila.responsable) respMes = fila.responsable;
    else if (fila) respMes = '(sin asignar)';
  } else {
    respMes = '(sin asignación cargada este mes)';
  }
  kv.appendChild(infoKV('Responsable mes', respMes));
  head.appendChild(kv);
  root.appendChild(head);

  // alertas
  const alert = alerta30(eq.id);
  if (alert) {
    const a = el('div', { class:'alert danger' },
      el('strong', {}, 'Alerta 30 días: '),
      'Causal ' + alert.causal + ' registrada. Han transcurrido ' + alert.dias + ' días sin acción posterior. La normativa exige retiro de circulación (Anexo 4).'
    );
    a.appendChild(el('div', {style:{marginTop:'6px'}},
      el('button', {class:'danger', onclick: () => abrirRetiroSeguridad(eq)}, 'Retirar de circulación + Anexo 4'),
      ' ',
      el('button', { onclick: () => abrirRegistrarMP(eq) }, 'Registrar nueva mantención')
    ));
    root.appendChild(a);
  }
  const ciclo = Object.values(state.correctivos).find(c => c.equipoId === eq.id && c.estado === 'abierto');
  if (ciclo) {
    root.appendChild(el('div', { class:'alert info' },
      el('strong', {}, 'Ciclo correctivo abierto. '),
      'Ruta ' + ciclo.ruta + ' · Eslabón actual: ' + ciclo.eslabonActivo + ' · ',
      el('a', { href:'#', onclick: (e)=>{ e.preventDefault(); abrirCiclo(ciclo); }}, 'Continuar')
    ));
  }

  // botones de acción
  if (!eq.isSlot) {
    const acciones = el('div', { class: 'panel' });
    acciones.appendChild(el('h3', {}, 'Acciones'));
    const btns = el('div', { class:'flex' });
    btns.appendChild(el('button', { class:'primary', onclick: () => abrirRegistrarMP(eq) }, 'Registrar mantención preventiva'));
    btns.appendChild(el('button', { onclick: () => abrirCorrectivoNuevo(eq) }, 'Abrir ciclo correctivo'));
    btns.appendChild(el('button', { onclick: () => abrirPendienteNuevo(eq) }, 'Crear pendiente'));
    btns.appendChild(el('button', { onclick: () => abrirCambioServicio(eq) }, 'Cambiar servicio / unidad'));
    btns.appendChild(el('button', { onclick: () => abrirAnexos(eq) }, 'Anexos imprimibles'));
    btns.appendChild(el('button', { class:'danger', onclick: () => abrirBaja(eq) }, 'Dar de baja'));
    acciones.appendChild(btns);
    root.appendChild(acciones);
  } else {
    const acciones = el('div', { class: 'panel' });
    acciones.appendChild(el('h3', {}, 'Slot disponible'));
    acciones.appendChild(el('div', {class:'muted', style:{marginBottom:'8px'}}, 'Este slot no recibe mantenciones. Puede promoverse a equipo activo cuando ingrese un equipo nuevo (R2).'));
    acciones.appendChild(el('button', { class:'primary', onclick: () => abrirPromocionSlot(eq) }, 'Promover slot a equipo activo'));
    root.appendChild(acciones);
  }

  // grilla anual
  const gridPanel = el('div', { class:'panel' });
  gridPanel.appendChild(el('h3', {}, 'Programación anual ' + state.meta.anio));
  const grid = el('div', { class:'year-grid' });
  for (let m = 1; m <= 12; m++) {
    const prog = eq.gridProgramada[m] || '';
    const ejec = eq.gridEjecutada[m] || '';
    const code = ejec || prog;
    const codeClass = code.startsWith('C') ? 'C' : code;
    const c = el('div', { class:'cell ' + (codeClass || ''), title: 'Programado: '+(prog||'∅')+' · Ejecutado: '+(ejec||'∅') });
    c.appendChild(el('div', {class:'mes'}, MESES_ABREV[m-1]));
    c.appendChild(el('div', {class:'v'}, code || '·'));
    grid.appendChild(c);
  }
  gridPanel.appendChild(grid);
  root.appendChild(gridPanel);

  // detalle: historial + timeline
  const detail = el('div', { class:'detail-grid' });
  // Historial
  const histPanel = el('div', { class:'panel' });
  histPanel.appendChild(el('h3', {}, 'Historial de mantenciones preventivas'));
  const ht = el('table');
  ht.appendChild(el('thead', {}, el('tr', {},
    el('th', {}, 'Mes'),
    el('th', {}, 'Fecha real'),
    el('th', {}, 'Resultado'),
    el('th', {}, 'Ejecutor'),
    el('th', {}, 'Origen'),
    el('th', {}, '')
  )));
  const htb = el('tbody');
  const regs = (eq.historial||[]).map(rid => state.registros[rid]).filter(Boolean).sort((a,b) => (b.anio - a.anio) || (b.mesContable - a.mesContable));
  if (!regs.length) htb.appendChild(el('tr', {}, el('td', {colspan:6, class:'muted'}, 'Sin registros aún.')));
  for (const r of regs) {
    const tr = el('tr');
    tr.appendChild(el('td', {}, MESES_ABREV[r.mesContable-1] + ' ' + r.anio));
    tr.appendChild(el('td', {}, fmtDate(r.fechaReal)));
    tr.appendChild(el('td', {}, r.resultado));
    tr.appendChild(el('td', {}, r.ejecutor || '—'));
    tr.appendChild(el('td', {}, el('span', {class:'pill'}, r.origen)));
    const acc = el('td');
    acc.appendChild(el('button', { onclick: (ev) => { ev.stopPropagation(); abrirEditarRegistro(r); }}, 'Editar'));
    acc.appendChild(el('span', {}, ' '));
    acc.appendChild(el('button', { class:'danger', onclick: async (ev) => {
      ev.stopPropagation();
      const ok = await confirmAsync('¿Eliminar registro de '+MESES_ABREV[r.mesContable-1]+' '+r.anio+'? Esta acción queda trazada (R8).', {danger:true});
      if (!ok) return;
      const ok2 = await confirmAsync('Confirmar nuevamente: eliminar es irreversible.', {danger:true});
      if (!ok2) return;
      delete state.registros[r.id];
      eq.historial = eq.historial.filter(x => x !== r.id);
      addEvent(eq.id, 'registro_eliminado', 'Registro eliminado: '+MESES_ABREV[r.mesContable-1]+' '+r.anio+' · '+r.resultado, { registroId: r.id });
      delete eq.gridEjecutada[r.mesContable];
      saveState();
      renderRoute();
    }}, 'Eliminar'));
    tr.appendChild(acc);
    htb.appendChild(tr);
  }
  ht.appendChild(htb);
  histPanel.appendChild(ht);
  detail.appendChild(histPanel);

  // Timeline
  const tlPanel = el('div', { class:'panel' });
  tlPanel.appendChild(el('h3', {}, 'Línea de tiempo'));
  const tl = el('ul', { class:'timeline scroll-y' });
  const eventos = state.eventos.filter(e => e.equipoId === eq.id).sort((a,b) => new Date(b.ts) - new Date(a.ts));
  if (!eventos.length) tl.appendChild(el('li', {class:'muted'}, 'Sin eventos.'));
  for (const e of eventos) {
    const li = el('li', { class: 'evt-' + (e.tipo.includes('mp')?'mp': e.tipo.includes('causal')?'causal': e.tipo.includes('correctivo')||e.tipo.includes('envio')||e.tipo.includes('recep')?'correctivo':'') });
    li.appendChild(el('div', { class:'ts' }, fmtDateTime(e.ts) + ' · ' + e.tipo));
    li.appendChild(el('div', { class:'desc' }, e.descripcion));
    tl.appendChild(li);
  }
  tlPanel.appendChild(tl);
  detail.appendChild(tlPanel);
  root.appendChild(detail);

  // pendientes asociados
  const pends = Object.values(state.pendientes).filter(p => p.equipoId === eq.id && p.estado !== 'Cerrado');
  if (pends.length) {
    const pp = el('div', { class:'panel' });
    pp.appendChild(el('h3', {}, 'Pendientes abiertos (' + pends.length + ')'));
    for (const p of pends) pp.appendChild(renderPendienteItem(p));
    root.appendChild(pp);
  }

  // ciclos correctivos
  const ciclos = Object.values(state.correctivos).filter(c => c.equipoId === eq.id).sort((a,b) => new Date(b.abiertoEn) - new Date(a.abiertoEn));
  if (ciclos.length) {
    const cp = el('div', { class:'panel' });
    cp.appendChild(el('h3', {}, 'Ciclos correctivos'));
    for (const c of ciclos) cp.appendChild(renderCicloItem(c));
    root.appendChild(cp);
  }

  return root;
}

/* ---- Registrar MP ---- */
function abrirRegistrarMP(eq) {
  // R12 aviso ciclo abierto
  const ciclo = Object.values(state.correctivos).find(c => c.equipoId === eq.id && c.estado === 'abierto');
  if (ciclo) {
    // mostrar aviso pero NO bloquear
    openModal('Ciclo correctivo abierto', el('div', {},
      el('div', { class:'alert info' }, 'Este equipo tiene un ciclo correctivo abierto (Ruta '+ciclo.ruta+', '+ciclo.eslabonActivo+'). El sistema avisa pero no bloquea (R12). Puedes continuar.'),
    ), [
      { label: 'Cancelar', onClick: () => closeModal() },
      { label: 'Continuar', primary: true, onClick: () => { closeModal(); _formMP(eq); } }
    ]);
  } else {
    _formMP(eq);
  }
}

function _formMP(eq, regExistente=null) {
  const hoy = new Date();
  const mesActual = hoy.getMonth() + 1;
  const asgKey = state.meta.anio + '-' + String(mesActual).padStart(2,'0');
  const asig = state.asignaciones[asgKey];
  const fila = asig?.filas.find(f => f.equipoId === eq.id);
  const ejecutorAsignado = fila?.responsable || '';

  const body = el('div');
  const form = el('div', { class:'form-grid' });

  function frow(label, input) { const d = el('div', { class:'form-row' }); d.appendChild(el('label', {}, label)); d.appendChild(input); return d; }

  const inpFecha = el('input', { type:'date', value: regExistente?.fechaReal?.slice(0,10) || hoy.toISOString().slice(0,10) });
  const inpMes = el('select');
  for (let i = 1; i <= 12; i++) inpMes.appendChild(el('option', { value: i }, MESES[i-1] + ' ' + state.meta.anio));
  inpMes.value = regExistente?.mesContable || mesActual;

  const inpResultado = el('select');
  inpResultado.appendChild(el('option', { value: 'SI' }, 'SI — ejecutada exitosamente'));
  for (const k in CAUSALES) inpResultado.appendChild(el('option', { value: k }, k + ' — ' + CAUSALES[k].slice(0, 80) + (CAUSALES[k].length>80?'…':'')));
  inpResultado.value = regExistente?.resultado || 'SI';

  const inpEjecutor = el('input', { type:'text', list:'tecnicos-list', value: regExistente?.ejecutor || ejecutorAsignado || '', placeholder: 'Nombre del ejecutor' });
  const inpEstado = el('select');
  for (const e of ['Operativo','No Operativo']) inpEstado.appendChild(el('option', {value:e}, e));
  inpEstado.value = regExistente?.estadoFinal || 'Operativo';

  const inpObs = el('textarea', {}, regExistente?.observaciones || '');

  // datalist
  if (!document.getElementById('tecnicos-list')) {
    const dl = el('datalist', { id:'tecnicos-list' });
    document.body.appendChild(dl);
  }
  const dl = document.getElementById('tecnicos-list');
  dl.innerHTML = '';
  for (const t of (state.tecnicos||[])) if (t.activo !== false) dl.appendChild(el('option', { value: t.nombre }));

  form.appendChild(frow('Fecha real de ejecución', inpFecha));
  form.appendChild(frow('Mes contable', inpMes));
  form.appendChild(frow('Resultado', inpResultado));
  form.appendChild(frow('Ejecutor', inpEjecutor));
  form.appendChild(frow('Estado final del equipo', inpEstado));
  body.appendChild(form);
  const obsWrap = el('div', { class:'form-row' });
  obsWrap.appendChild(el('label', {}, 'Observaciones'));
  obsWrap.appendChild(inpObs);
  body.appendChild(obsWrap);

  // hint causal Grupo A
  const hint = el('div', { id:'hint-causal', class:'muted' });
  body.appendChild(hint);
  function actualizarHint() {
    const v = inpResultado.value;
    if (GRUPO_A.includes(v)) hint.innerHTML = '<div class="alert warn">Causal del Grupo A. Se iniciará conteo de 30 días desde fin de mes (R5).</div>';
    else if (GRUPO_B.includes(v)) hint.innerHTML = '<div class="alert info">Causal del Grupo B (espera abierta). No penaliza cumplimiento.</div>';
    else hint.innerHTML = '';
  }
  inpResultado.addEventListener('change', actualizarHint);
  actualizarHint();

  openModal(regExistente ? 'Editar registro de mantención' : 'Registrar mantención preventiva', body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: regExistente ? 'Guardar cambios' : 'Guardar registro', primary: true, onClick: () => {
      const data = {
        fechaReal: inpFecha.value ? new Date(inpFecha.value).toISOString() : null,
        mesContable: +inpMes.value,
        anio: state.meta.anio,
        resultado: inpResultado.value,
        ejecutor: inpEjecutor.value.trim(),
        estadoFinal: inpEstado.value,
        observaciones: inpObs.value.trim(),
        origen: regExistente?.origen || 'manual',
        createdAt: regExistente?.createdAt || nowIso()
      };
      guardarMP(eq, data, regExistente);
      closeModal();
    }}
  ]);
  // focus
  setTimeout(()=> inpFecha.focus(), 60);
}

function guardarMP(eq, data, regExistente) {
  let r;
  if (regExistente) {
    const original = { ...regExistente };
    r = regExistente;
    Object.assign(r, data, { editadoEn: nowIso() });
    addEvent(eq.id, 'mp_editada', 'Registro editado · ' + MESES_ABREV[r.mesContable-1] + ' ' + r.anio + ' · ' + r.resultado, { antes: original, despues: r });
  } else {
    r = { id: uid(), equipoId: eq.id, ...data };
    state.registros[r.id] = r;
    eq.historial = eq.historial || [];
    eq.historial.push(r.id);
    addEvent(eq.id, 'mp_registrada', 'MP registrada · ' + MESES_ABREV[r.mesContable-1] + ' ' + r.anio + ' · ' + r.resultado + (r.ejecutor ? ' · ' + r.ejecutor : ''));
  }
  rec.log('mp_guardada', { equipo: eq.serie || eq.carpeta, mes: r.mesContable, resultado: r.resultado });

  // marcar grilla
  if (r.resultado === 'SI') {
    eq.gridEjecutada[r.mesContable] = 'SI';
    if (r.estadoFinal === 'Operativo') eq.estado = 'Operativo';
    if (r.estadoFinal === 'No Operativo') {
      eq.estado = 'No Operativo';
      saveState();
      // ofrecer abrir correctivo
      confirmAsync('La mantención terminó con estado No Operativo. ¿Abrir ciclo correctivo ahora?', { okLabel: 'Abrir ciclo' }).then(ok => {
        if (ok) abrirCorrectivoNuevo(eq, { fromMP: r });
      });
    }
  } else if (/^C[1-8]$/.test(r.resultado)) {
    eq.gridEjecutada[r.mesContable] = r.resultado;
    // marcar R en mes siguiente
    const sigMes = r.mesContable === 12 ? null : r.mesContable + 1;
    if (sigMes) {
      if (!eq.gridProgramada[sigMes]) eq.gridProgramada[sigMes] = 'R';
    }
    addEvent(eq.id, 'causal_registrada', 'Causal ' + r.resultado + ' en ' + MESES_ABREV[r.mesContable-1]);
    // C2/C3 sugerir correctivo
    if (r.resultado === 'C2' || r.resultado === 'C3') {
      const ciclo = Object.values(state.correctivos).find(c => c.equipoId === eq.id && c.estado === 'abierto');
      if (ciclo) {
        // modal con 3 opciones (R sin preselección)
        openModal('Ciclo correctivo abierto · decidir acción', el('div', {},
          el('div', { class:'alert info' }, 'Este equipo ya tiene un ciclo correctivo abierto. Elige cómo registrar esta causal:')
        ), [
          { label: 'Solo registrar la causal', onClick: () => { closeModal(); toast('Solo se registró la causal.'); }},
          { label: 'Vincular al ciclo abierto', onClick: () => { closeModal(); abrirCiclo(ciclo); }},
          { label: 'Crear solicitud independiente', onClick: () => { closeModal(); abrirCorrectivoNuevo(eq); }}
        ]);
      } else {
        confirmAsync('Causal ' + r.resultado + ': ¿abrir un ciclo correctivo para trazar el trabajo subyacente?', { okLabel: 'Abrir ciclo' }).then(ok => {
          if (ok) abrirCorrectivoNuevo(eq, { fromMP: r });
        });
      }
    }
  }
  saveState();
  renderRoute();
  toast(regExistente ? 'Registro actualizado.' : 'Registro guardado.');
}

function abrirEditarRegistro(r) {
  const eq = state.equipos[r.equipoId];
  _formMP(eq, r);
}

/* ---- Correctivo ---- */
function abrirCorrectivoNuevo(eq, opts={}) {
  const ciclo = {
    id: uid(),
    equipoId: eq.id,
    estado: 'abierto',
    ruta: null,
    eslabonActivo: 'Solicitud',
    abiertoEn: nowIso(),
    cerradoEn: null,
    folio: '',
    eslabones: { Solicitud: null, Diagnóstico: null, Compra: null, 'Envío': null, 'Recepción': null, 'Reparación': null }
  };
  state.correctivos[ciclo.id] = ciclo;
  if (eq.estado !== 'No Operativo' && eq.estado !== 'Servicio Técnico') {
    eq.estado = 'No Operativo';
  }
  addEvent(eq.id, 'correctivo_abierto', 'Ciclo correctivo abierto');
  saveState();
  abrirCiclo(ciclo);
}

function abrirCiclo(ciclo) {
  const eq = state.equipos[ciclo.equipoId];
  const body = el('div');
  body.appendChild(el('div', {class:'muted'}, eq.familia + ' · ' + (eq.marca||'') + ' ' + (eq.modelo||'') + ' · Serie ' + (eq.serie||'—')));

  // ruta
  const rutaSel = el('select');
  rutaSel.appendChild(el('option', {value:''}, 'Selecciona ruta…'));
  rutaSel.appendChild(el('option', {value:'A'}, 'Ruta A — Reparación interna directa'));
  rutaSel.appendChild(el('option', {value:'B'}, 'Ruta B — Compra de repuesto luego envío'));
  rutaSel.appendChild(el('option', {value:'C'}, 'Ruta C — Envío a ST para diagnóstico externo'));
  rutaSel.value = ciclo.ruta || '';
  rutaSel.addEventListener('change', () => {
    ciclo.ruta = rutaSel.value || null;
    saveState();
    abrirCiclo(ciclo);
  });

  const rutaPanel = el('div', {class:'form-row'});
  rutaPanel.appendChild(el('label', {}, 'Ruta (se decide en el diagnóstico)'));
  rutaPanel.appendChild(rutaSel);
  body.appendChild(rutaPanel);

  // steps
  const steps = ciclo.ruta ? RUTAS_CORRECTIVO[ciclo.ruta] : ['Solicitud','Diagnóstico','…'];
  const stepsDiv = el('div', { class:'cycle-steps' });
  for (const s of steps) {
    const done = ciclo.eslabones[s] && ciclo.eslabones[s].completado;
    const active = s === ciclo.eslabonActivo;
    stepsDiv.appendChild(el('div', { class: 'cycle-step ' + (done?'done':'') + (active?' active':'') }, s));
  }
  body.appendChild(stepsDiv);

  // Eslabón activo
  const elActivo = ciclo.eslabonActivo;
  body.appendChild(el('h3', {}, 'Eslabón: ' + elActivo));
  const fg = el('div', { class: 'form-grid' });

  const inputs = {};
  function add(label, type='text', initial='') {
    const d = el('div', { class:'form-row' });
    d.appendChild(el('label', {}, label));
    let inp;
    if (type === 'textarea') inp = el('textarea', {}, initial);
    else if (type === 'select') {
      inp = el('select');
      for (const op of arguments[3]) inp.appendChild(el('option', { value: op }, op));
      inp.value = initial || arguments[3][0];
    } else inp = el('input', { type: type, value: initial });
    d.appendChild(inp);
    inputs[label] = inp;
    fg.appendChild(d);
  }
  const eslabData = ciclo.eslabones[elActivo] || {};
  if (elActivo === 'Solicitud') {
    add('Folio SIGEM (opcional)', 'text', eslabData.folioSigem || ciclo.folio || '');
    add('Fecha de la solicitud', 'date', eslabData.fecha || new Date().toISOString().slice(0,10));
    add('Descripción del problema', 'textarea', eslabData.problema || '');
    add('Responsable SEC', 'text', eslabData.responsable || '');
  } else if (elActivo === 'Diagnóstico') {
    add('Observaciones del diagnóstico', 'textarea', eslabData.observaciones || '');
    add('Fecha diagnóstico', 'date', eslabData.fecha || new Date().toISOString().slice(0,10));
  } else if (elActivo === 'Compra') {
    add('Estado OC', 'select', eslabData.estadoOC || 'En gestión', ['En gestión','Cotizada','OC emitida','Aprobación denegada']);
    add('Empresa proveedora', 'text', eslabData.empresa || '');
    add('Folio OC', 'text', eslabData.folioOC || '');
    add('Monto', 'number', eslabData.monto || '');
  } else if (elActivo === 'Envío') {
    add('Folio de envío', 'text', eslabData.folioEnvio || '');
    add('Empresa receptora', 'text', eslabData.empresa || '');
    add('Fecha de envío', 'date', eslabData.fecha || new Date().toISOString().slice(0,10));
    add('Responsable SEC', 'text', eslabData.responsable || '');
  } else if (elActivo === 'Recepción') {
    add('Fecha de retorno', 'date', eslabData.fecha || new Date().toISOString().slice(0,10));
    add('¿Fue reparado?', 'select', eslabData.reparado || 'Sí', ['Sí','No']);
    add('Observaciones recepción', 'textarea', eslabData.observaciones || '');
  } else if (elActivo === 'Reparación') {
    add('Descripción de los trabajos realizados', 'textarea', eslabData.trabajos || '');
    add('Fecha de cierre', 'date', eslabData.fecha || new Date().toISOString().slice(0,10));
  }
  body.appendChild(fg);

  const footer = [
    { label: 'Cerrar', onClick: () => { closeModal(); renderRoute(); } },
    { label: 'Guardar eslabón', primary: true, onClick: () => {
      const data = {};
      for (const k in inputs) data[k] = inputs[k].value;
      data.completado = true;
      ciclo.eslabones[elActivo] = data;
      // efectos por eslabón
      if (elActivo === 'Solicitud') {
        ciclo.folio = data['Folio SIGEM (opcional)'] || ciclo.folio;
        addEvent(eq.id, 'correctivo_solicitud', 'Solicitud registrada', { folio: ciclo.folio });
      }
      if (elActivo === 'Diagnóstico') {
        addEvent(eq.id, 'correctivo_diagnostico', 'Diagnóstico registrado');
      }
      if (elActivo === 'Compra') {
        addEvent(eq.id, 'correctivo_compra', 'Compra/cotización: ' + data['Estado OC']);
        if (data['Estado OC'] === 'Aprobación denegada') {
          // cerrar ciclo sin reparar, equipo queda No Operativo
          ciclo.estado = 'cerrado-sin-reparar';
          ciclo.cerradoEn = nowIso();
          eq.estado = 'No Operativo';
          addEvent(eq.id, 'correctivo_cerrado', 'Ciclo cerrado sin reparar: aprobación denegada.');
          saveState();
          closeModal();
          renderRoute();
          toast('Ciclo cerrado sin reparar (aprobación denegada).');
          return;
        }
      }
      if (elActivo === 'Envío') {
        eq.estado = 'Servicio Técnico';
        addEvent(eq.id, 'correctivo_envio', 'Equipo enviado a servicio técnico (folio ' + (data['Folio de envío']||'—') + ')', { folio: data['Folio de envío'] });
      }
      if (elActivo === 'Recepción') {
        eq.estado = 'No Operativo';
        addEvent(eq.id, 'correctivo_recepcion', 'Equipo recibido del servicio técnico. Reparado: ' + data['¿Fue reparado?']);
      }
      if (elActivo === 'Reparación') {
        // R10: única transición automática a Operativo
        eq.estado = 'Operativo';
        ciclo.estado = 'cerrado';
        ciclo.cerradoEn = nowIso();
        addEvent(eq.id, 'correctivo_cerrado', 'Reparación cerrada. Equipo Operativo.');
      }
      // avanzar al siguiente eslabón según ruta
      const seq = ciclo.ruta ? RUTAS_CORRECTIVO[ciclo.ruta] : ['Solicitud','Diagnóstico'];
      const idx = seq.indexOf(elActivo);
      if (idx >= 0 && idx < seq.length - 1) ciclo.eslabonActivo = seq[idx+1];
      saveState();
      rec.log('correctivo_eslabon_guardado', { equipo: eq.serie || eq.carpeta, eslabon: elActivo, ruta: ciclo.ruta });
      if (ciclo.estado !== 'abierto') {
        closeModal();
        renderRoute();
      } else {
        abrirCiclo(ciclo);
      }
    }}
  ];
  openModal('Ciclo correctivo · ' + (eq.familia||'Equipo') + ' · ' + (eq.serie||eq.carpeta), body, footer);
}

function renderCicloItem(c) {
  const seq = c.ruta ? RUTAS_CORRECTIVO[c.ruta] : ['Solicitud','Diagnóstico'];
  const div = el('div', { style:{borderBottom:'1px solid var(--border)', padding:'8px 0'} });
  div.appendChild(el('div', { class:'flex'},
    el('strong', {}, 'Ciclo ' + (c.estado==='abierto'?'abierto':'cerrado') + ' · Ruta ' + (c.ruta||'?')),
    el('span', {class:'pill'}, 'Abierto: ' + fmtDate(c.abiertoEn)),
    c.cerradoEn ? el('span', {class:'pill'}, 'Cerrado: ' + fmtDate(c.cerradoEn)) : null,
    c.folio ? el('span', {class:'pill'}, 'Folio ' + c.folio) : null,
    el('span', { class:'grow' }),
    el('button', { onclick: () => abrirCiclo(c) }, c.estado==='abierto' ? 'Continuar' : 'Ver')
  ));
  const stepsDiv = el('div', { class:'cycle-steps' });
  for (const s of seq) {
    const done = c.eslabones[s] && c.eslabones[s].completado;
    const active = s === c.eslabonActivo && c.estado === 'abierto';
    stepsDiv.appendChild(el('div', { class: 'cycle-step ' + (done?'done':'') + (active?' active':'') }, s));
  }
  div.appendChild(stepsDiv);
  return div;
}

/* ---- Pendiente ---- */
function abrirPendienteNuevo(eq=null) {
  const desc = el('input', { type:'text', placeholder:'Descripción' });
  const resp = el('input', { type:'text', placeholder:'Responsable' });
  const comp = el('input', { type:'date' });
  const body = el('div', { class:'form-grid' },
    el('div', { class:'form-row' }, el('label', {}, 'Descripción'), desc),
    el('div', { class:'form-row' }, el('label', {}, 'Responsable'), resp),
    el('div', { class:'form-row' }, el('label', {}, 'Fecha de compromiso'), comp)
  );
  openModal('Nuevo pendiente' + (eq ? ' · ' + (eq.serie||eq.carpeta) : ''), body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: 'Guardar', primary: true, onClick: () => {
      if (!desc.value.trim()) return toast('Descripción requerida');
      const p = {
        id: uid(),
        equipoId: eq?.id || null,
        descripcion: desc.value.trim(),
        responsable: resp.value.trim(),
        fechaCreacion: nowIso(),
        fechaCompromiso: comp.value || null,
        estado: 'Abierto',
        log: [{ ts: nowIso(), nota: 'Pendiente creado' }],
        subtareas: []
      };
      state.pendientes[p.id] = p;
      if (eq) addEvent(eq.id, 'pendiente_creado', 'Pendiente: ' + p.descripcion);
      saveState();
      closeModal();
      toast('Pendiente creado.');
      renderRoute();
    }}
  ]);
}

function renderPendienteItem(p) {
  const vencido = p.fechaCompromiso && new Date(p.fechaCompromiso) < new Date();
  return el('div', { style: {borderBottom:'1px solid var(--border)', padding:'6px 0'} },
    el('div', { class:'flex' },
      vencido ? el('span', {class:'badge no-operativo'}, 'Vencido') : null,
      el('span', {class:'pill'}, p.estado),
      el('strong', {}, p.descripcion),
      el('span', { class:'grow' }),
      el('span', {class:'muted'}, 'Compromiso: ' + (p.fechaCompromiso ? fmtDate(p.fechaCompromiso) : '—')),
      el('select', { onchange: (e) => { p.estado = e.target.value; p.log.push({ts:nowIso(), nota:'Estado → '+p.estado}); saveState(); renderRoute(); } },
        ['Abierto','En Curso','Esperando','Cerrado'].map(s => el('option', {value:s, ...(p.estado===s?{selected:'selected'}:{})}, s))
      )
    ),
    el('div', { class:'muted', style:{fontSize:'12px'}}, (p.responsable || 'sin responsable') + (p.equipoId ? ' · equipo ' + (state.equipos[p.equipoId]?.serie || state.equipos[p.equipoId]?.carpeta || '—') : ''))
  );
}

/* ---- Baja / Retiro / Promoción slot / Cambio servicio / Anexos ---- */
function abrirBaja(eq) {
  const tipo = el('select');
  for (const t of ['Administrativa','Técnica']) tipo.appendChild(el('option', {value:t}, t));
  const motivo = el('textarea', {}, '');
  const body = el('div', {},
    el('div', { class:'alert warn' }, 'Acción destructiva. El equipo dejará de recibir mantenciones. El historial se preserva.'),
    el('div', { class:'form-row' }, el('label', {}, 'Tipo de baja'), tipo),
    el('div', { class:'form-row' }, el('label', {}, 'Motivo'), motivo)
  );
  openModal('Dar de baja equipo', body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: 'Confirmar baja', danger: true, onClick: async () => {
      const ok = await confirmAsync('Confirmar nuevamente: registrar baja ' + tipo.value, { danger:true });
      if (!ok) return;
      eq.estado = 'De Baja';
      eq.baja = { tipo: tipo.value, motivo: motivo.value.trim(), fecha: nowIso() };
      const mesActual = new Date().getMonth() + 1;
      eq.gridEjecutada[mesActual] = 'BAJA';
      addEvent(eq.id, 'baja', 'Baja ' + tipo.value + ': ' + motivo.value.trim());
      saveState();
      closeModal();
      renderRoute();
      toast('Equipo dado de baja.');
    }}
  ]);
}

function abrirRetiroSeguridad(eq) {
  const motivo = el('textarea', {}, 'Equipo excedió plazo de 30 días tras causal de Grupo A sin acciones posteriores.');
  const body = el('div', {},
    el('div', { class:'alert danger' }, 'Retiro de circulación por seguridad. Se generará Anexo 4 imprimible. El equipo queda Fuera de Servicio hasta validar retorno a operativo.'),
    el('div', { class:'form-row' }, el('label', {}, 'Causa'), motivo)
  );
  openModal('Retiro de circulación por seguridad', body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: 'Confirmar retiro', danger: true, onClick: () => {
      eq.estado = 'Fuera de Servicio';
      const mesActual = new Date().getMonth() + 1;
      eq.gridEjecutada[mesActual] = 'FS';
      eq.retiroSeguridad = { fecha: nowIso(), motivo: motivo.value.trim() };
      addEvent(eq.id, 'retiro_seguridad', 'Equipo retirado por seguridad (Anexo 4): ' + motivo.value.trim());
      saveState();
      closeModal();
      renderRoute();
      toast('Equipo retirado de circulación. Generar Anexo 4 desde la ficha.');
    }}
  ]);
}

function abrirPromocionSlot(eq) {
  const f = {};
  function inp(label, prop) {
    f[prop] = el('input', { type:'text', value: eq[prop]||'' });
    return el('div', { class:'form-row' }, el('label', {}, label), f[prop]);
  }
  const body = el('div', { class:'form-grid' },
    inp('Familia', 'familia'),
    inp('Marca', 'marca'),
    inp('Modelo', 'modelo'),
    inp('Serie', 'serie'),
    inp('Inventario', 'inventario'),
    inp('Año adq.', 'anioAdq'),
    inp('Procedencia', 'procedencia'),
    inp('Frecuencia (si garantía)', 'frecuencia'),
    inp('Servicio', 'servicio'),
    inp('Unidad', 'unidad')
  );
  openModal('Promover slot a equipo activo', body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: 'Promover', primary: true, onClick: () => {
      for (const k in f) eq[k] = f[k].value.trim();
      eq.isSlot = false;
      eq.estado = 'Operativo';
      const mesActual = new Date().getMonth() + 1;
      eq.gridProgramada[mesActual] = 'PM';
      addEvent(eq.id, 'puesta_en_marcha', 'Slot promovido a equipo activo. Marca ' + (eq.marca||'') + ' Modelo ' + (eq.modelo||'') + ' Serie ' + (eq.serie||'—'));
      recalcServicios();
      saveState();
      closeModal();
      renderRoute();
      toast('Slot promovido. Se generó marca PM en mes actual. Anexo 5 disponible.');
    }}
  ]);
}

function abrirCambioServicio(eq) {
  const inpSrv = el('input', { type:'text', list:'srv-list', value: eq.servicio || '' });
  const inpUnd = el('input', { type:'text', value: eq.unidad || '' });
  const inpUbi = el('input', { type:'text', value: eq.ubicacion || '' });
  let dl = document.getElementById('srv-list');
  if (!dl) { dl = el('datalist', { id:'srv-list' }); document.body.appendChild(dl); }
  dl.innerHTML = '';
  for (const s of state.servicios) dl.appendChild(el('option', { value: s }));
  const body = el('div', { class:'form-grid' },
    el('div', { class:'form-row' }, el('label', {}, 'Servicio'), inpSrv),
    el('div', { class:'form-row' }, el('label', {}, 'Unidad'), inpUnd),
    el('div', { class:'form-row' }, el('label', {}, 'Ubicación'), inpUbi)
  );
  openModal('Cambiar servicio / unidad', body, [
    { label: 'Cancelar', onClick: () => closeModal() },
    { label: 'Guardar', primary: true, onClick: () => {
      const antes = `${eq.servicio||'∅'} / ${eq.unidad||'∅'} / ${eq.ubicacion||'∅'}`;
      eq.servicio = inpSrv.value.trim();
      eq.unidad = inpUnd.value.trim();
      eq.ubicacion = inpUbi.value.trim();
      const despues = `${eq.servicio||'∅'} / ${eq.unidad||'∅'} / ${eq.ubicacion||'∅'}`;
      addEvent(eq.id, 'cambio_ubicacion', 'Cambio: '+antes+' → '+despues);
      recalcServicios();
      saveState();
      closeModal();
      renderRoute();
      toast('Ubicación actualizada.');
    }}
  ]);
}

function abrirAnexos(eq) {
  const body = el('div');
  body.appendChild(el('p', {}, 'Selecciona el anexo a generar. Se abre versión imprimible en nueva ventana.'));
  const list = el('div', { class:'form-grid' });
  const anexos = [
    { id: '1', label: 'Anexo 1 — Ficha técnica del equipo', cond: () => !eq.isSlot },
    { id: '3', label: 'Anexo 3 — Reporte de causas de reprogramación', cond: () => (eq.historial||[]).some(rid => /^C[1-8]$/.test(state.registros[rid]?.resultado)) },
    { id: '4', label: 'Anexo 4 — Reporte retiro de circulación por seguridad', cond: () => !!eq.retiroSeguridad || !!alerta30(eq.id) },
    { id: '5', label: 'Anexo 5 — Acta puesta en marcha', cond: () => !eq.isSlot }
  ];
  // Anexos 2.x — protocolo por familia
  anexos.push({ id: '2', label: 'Anexo 2 — Protocolo de inspección por familia (lista de chequeo)', cond: () => !eq.isSlot });
  for (const a of anexos) {
    if (!a.cond()) continue;
    list.appendChild(el('button', { onclick: () => generarAnexo(a.id, eq) }, a.label));
  }
  body.appendChild(list);
  openModal('Anexos imprimibles', body, [
    { label: 'Cerrar', onClick: () => closeModal() }
  ]);
}

function generarAnexo(id, eq) {
  const w = window.open('', '_blank');
  if (!w) return toast('Bloqueador de pop-ups impide abrir el anexo.');
  const css = `body{font-family:Arial,sans-serif;font-size:12pt;color:#000;padding:24px;}
    h1{font-size:14pt;text-align:center;margin:0 0 4px;}
    h2{font-size:12pt;text-align:center;margin:0 0 16px;font-weight:normal;}
    table{width:100%;border-collapse:collapse;margin-bottom:14px;}
    table.kv th{text-align:left;background:#eee;padding:5px;border:1px solid #aaa;width:35%;}
    table.kv td{padding:5px;border:1px solid #aaa;}
    .firmas{margin-top:40px;display:flex;justify-content:space-around;}
    .firma{text-align:center;width:240px;}
    .firma .line{border-top:1px solid #000;margin-top:36px;padding-top:4px;font-size:11pt;}
    .badge{display:inline-block;border:1px solid #000;padding:2px 6px;margin-right:4px;font-size:10pt;}
    @media print {.no-print{display:none;}}
  `;
  let html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Anexo ${id} — ${eq.serie||eq.carpeta}</title><style>${css}</style></head><body>`;
  html += `<h1>HOSPITAL DR. HERNÁN HENRÍQUEZ ARAVENA</h1>`;
  html += `<h2>Subdepartamento Equipamiento Clínico · Anexo ${id}</h2>`;
  const k = (l, v) => `<tr><th>${l}</th><td>${v||'—'}</td></tr>`;
  html += `<table class="kv">${k('Familia', eq.familia)}${k('Marca/Modelo', (eq.marca||'')+' '+(eq.modelo||''))}${k('Número de serie', eq.serie)}${k('Número de inventario', eq.inventario)}${k('Número de carpeta', eq.carpeta)}${k('Servicio clínico', eq.servicio)}${k('Unidad', eq.unidad)}${k('Ubicación', eq.ubicacion)}${k('Año adquisición', eq.anioAdq)}${k('Procedencia', eq.procedencia)}${k('Clasificación', eq.clasificacion)}${k('Frecuencia MP', eq.frecuencia || PERIODICIDAD[eq.familia])}${k('Estado actual', eq.estado)}</table>`;

  if (id === '1') {
    // Resumen del historial
    html += '<h3>Resumen de mantenciones</h3>';
    html += '<table class="kv"><tr><th>Mes contable</th><th>Resultado</th><th>Ejecutor</th><th>Observaciones</th></tr>';
    const regs = (eq.historial||[]).map(rid => state.registros[rid]).filter(Boolean).sort((a,b) => (b.anio - a.anio) || (b.mesContable - a.mesContable));
    for (const r of regs) html += `<tr><td>${MESES_ABREV[r.mesContable-1]+' '+r.anio}</td><td>${r.resultado}</td><td>${r.ejecutor||'—'}</td><td>${r.observaciones||''}</td></tr>`;
    html += '</table>';
  }
  if (id === '2') {
    html += `<h3>Protocolo de inspección — ${eq.familia||''}</h3>`;
    html += `<p><i>Lista de chequeo a completar en terreno. Esta es una versión genérica del protocolo; reemplazar por la lista institucional oficial cuando esté disponible.</i></p>`;
    html += `<table class="kv"><tr><th>Punto a verificar</th><th>OK</th><th>Observación</th></tr>`;
    for (const x of ['Inspección visual general','Limpieza externa','Funcionamiento general','Accesorios y cables','Calibración','Pruebas eléctricas','Estado de batería','Etiquetas y trazabilidad']) {
      html += `<tr><td>${x}</td><td style="width:60px;text-align:center;">▢</td><td style="width:40%;">&nbsp;</td></tr>`;
    }
    html += '</table>';
  }
  if (id === '3') {
    html += '<h3>Causales registradas</h3>';
    html += '<table class="kv"><tr><th>Mes</th><th>Causal</th><th>Texto oficial</th></tr>';
    const causales = (eq.historial||[]).map(rid => state.registros[rid]).filter(r => r && /^C[1-8]$/.test(r.resultado));
    for (const r of causales) html += `<tr><td>${MESES_ABREV[r.mesContable-1]+' '+r.anio}</td><td>${r.resultado}</td><td>${CAUSALES[r.resultado]}</td></tr>`;
    html += '</table>';
  }
  if (id === '4') {
    html += '<h3>Retiro de circulación por seguridad</h3>';
    html += '<p>Marque la causal que motiva el retiro (Grupo A):</p>';
    for (const c of GRUPO_A) html += `<div><span class="badge">▢ ${c}</span> ${CAUSALES[c]}</div>`;
    if (eq.retiroSeguridad) html += `<p><b>Motivo registrado:</b> ${eq.retiroSeguridad.motivo||'—'}</p>`;
  }
  if (id === '5') {
    html += '<h3>Acta de puesta en marcha</h3>';
    html += '<p>El equipo identificado precedentemente se incorpora al programa de mantención preventiva del hospital.</p>';
  }
  html += `<div class="firmas">
    <div class="firma"><div class="line">Jefe Subdepartamento Equipamiento Clínico</div></div>
    <div class="firma"><div class="line">Supervisor Servicio Clínico</div></div>
  </div>`;
  html += `<div class="no-print" style="margin-top:24px;text-align:center;"><button onclick="window.print()">Imprimir</button></div>`;
  html += `</body></html>`;
  w.document.write(html); w.document.close();
  rec.log('anexo_generado', { id, equipo: eq.serie||eq.carpeta });
}

/* ---- Dashboard ---- */
function renderDashboard() {
  const equipos = Object.values(state.equipos).filter(e => !e.isSlot);
  const root = el('div');
  if (!equipos.length) return renderEmpty();

  const mes = new Date().getMonth() + 1;
  const programados = equipos.filter(e => e.gridProgramada[mes]);
  const ejecutados = programados.filter(e => e.gridEjecutada[mes] === 'SI');
  const causales = equipos.flatMap(e => (e.historial||[]).map(rid => state.registros[rid])).filter(r => r && r.anio === state.meta.anio && /^C[1-8]$/.test(r.resultado));
  const alertas = equipos.filter(e => alerta30(e.id));
  const noOper = equipos.filter(e => e.estado === 'No Operativo');
  const enST = equipos.filter(e => e.estado === 'Servicio Técnico');
  const pendVencidos = Object.values(state.pendientes).filter(p => p.estado !== 'Cerrado' && p.fechaCompromiso && new Date(p.fechaCompromiso) < new Date());

  const stats = el('div', { class:'stats' });
  function s(label, value, kind) {
    return el('div', {class:'stat'}, el('div',{class:'label'}, label), el('div', { class:'value', style: kind ? {color: 'var(--'+kind+')'} : {}}, value));
  }
  stats.appendChild(s('Cumplimiento mes ('+MESES_ABREV[mes-1]+')', programados.length ? Math.round(ejecutados.length/programados.length*100) + '%' : '—'));
  stats.appendChild(s('Equipos con alerta 30 días', alertas.length, alertas.length ? 'danger' : null));
  stats.appendChild(s('No operativos', noOper.length, noOper.length ? 'warn' : null));
  stats.appendChild(s('En servicio técnico', enST.length));
  stats.appendChild(s('Pendientes vencidos', pendVencidos.length, pendVencidos.length ? 'warn' : null));
  stats.appendChild(s('Equipos activos', equipos.length));
  root.appendChild(stats);

  // distribución causales
  const causMap = {};
  for (const r of causales) causMap[r.resultado] = (causMap[r.resultado]||0) + 1;
  const cp = el('div', { class:'panel' });
  cp.appendChild(el('h3', {}, 'Distribución de causales · año ' + state.meta.anio));
  const tbl = el('table');
  tbl.appendChild(el('thead', {}, el('tr', {}, el('th',{},'Causal'), el('th',{},'Total'), el('th',{},'Texto oficial'))));
  const tb = el('tbody');
  for (const c of Object.keys(CAUSALES)) tb.appendChild(el('tr', {}, el('td',{},c), el('td',{}, String(causMap[c]||0)), el('td',{class:'muted', style:{fontSize:'12px'}}, CAUSALES[c])));
  tbl.appendChild(tb);
  cp.appendChild(tbl);
  root.appendChild(cp);

  // alertas listadas
  if (alertas.length) {
    const ap = el('div', { class:'panel' });
    ap.appendChild(el('h3', {}, 'Equipos con alerta de 30 días'));
    for (const e of alertas) {
      const a = alerta30(e.id);
      ap.appendChild(el('div', { style:{padding:'4px 0', cursor:'pointer'}, onclick: () => location.hash = '#/equipo/'+e.id },
        el('strong', {}, (e.familia||'?') + ' · ' + (e.marca||'') + ' ' + (e.modelo||'') + ' · ' + (e.serie||e.carpeta||'—')),
        ' — Causal ', el('b', {}, a.causal), ' · ', a.dias, ' días sin acción posterior.'
      ));
    }
    root.appendChild(ap);
  }
  return root;
}

/* ---- Pendientes ---- */
function renderPendientes() {
  const lista = Object.values(state.pendientes);
  const root = el('div');
  const head = el('div', {class:'panel'});
  head.appendChild(el('h2', {}, 'Pendientes (' + lista.length + ')'));
  head.appendChild(el('button', { class:'primary', onclick: () => abrirPendienteNuevo() }, 'Nuevo pendiente'));
  root.appendChild(head);
  const grupos = {Vencidos:[], 'Por vencer':[], Abierto:[], 'En Curso':[], Esperando:[], Cerrado:[]};
  const hoy = new Date();
  for (const p of lista) {
    if (p.estado !== 'Cerrado' && p.fechaCompromiso && new Date(p.fechaCompromiso) < hoy) grupos.Vencidos.push(p);
    else if (p.estado !== 'Cerrado' && p.fechaCompromiso && (new Date(p.fechaCompromiso) - hoy) < 1000*60*60*24*7) grupos['Por vencer'].push(p);
    else grupos[p.estado]?.push(p);
  }
  for (const g in grupos) {
    if (!grupos[g].length) continue;
    const pp = el('div', { class:'panel' });
    pp.appendChild(el('h3', {}, g + ' (' + grupos[g].length + ')'));
    for (const p of grupos[g]) pp.appendChild(renderPendienteItem(p));
    root.appendChild(pp);
  }
  if (!lista.length) root.appendChild(el('div', {class:'panel muted'}, 'No hay pendientes registrados.'));
  return root;
}

/* ---- Asignación mensual ---- */
function renderAsignacion() {
  const root = el('div');
  const panel = el('div', { class:'panel' });
  panel.appendChild(el('h2', {}, 'Asignación mensual de responsables'));
  const fila = el('div', { class:'filters' });
  const selMes = el('select');
  const hoy = new Date();
  for (let m = 1; m <= 12; m++) selMes.appendChild(el('option', {value:m}, MESES[m-1] + ' ' + state.meta.anio));
  selMes.value = hoy.getMonth() + 1;
  fila.appendChild(selMes);
  fila.appendChild(el('button', { class:'primary', onclick: () => generarAsignacionCSV(+selMes.value) }, 'Generar planilla CSV'));
  fila.appendChild(el('button', { onclick: () => $('#filePickerAsig').click() }, 'Cargar planilla completada'));
  panel.appendChild(fila);
  panel.appendChild(el('div', { class:'muted', style:{marginTop:'6px'} }, 'La planilla incluye los equipos programados del mes con su identificación. El operador completa la columna Responsable y vuelve a cargarla. (R1: la columna del maestro se ignora.)'));
  root.appendChild(panel);

  // mostrar asignación actual
  const key = state.meta.anio + '-' + String(+selMes.value).padStart(2,'0');
  const asg = state.asignaciones[key];
  if (asg) {
    const a = el('div', { class:'panel' });
    a.appendChild(el('h3', {}, 'Asignación cargada para ' + MESES[+selMes.value - 1] + ' ' + state.meta.anio));
    a.appendChild(el('div', {class:'muted'}, 'Cargada: ' + fmtDateTime(asg.cargadoEn || asg.generadoEn)));
    const t = el('table');
    t.appendChild(el('thead', {}, el('tr', {}, el('th',{},'Carpeta'), el('th',{},'Equipo'), el('th',{},'Servicio'), el('th',{},'Tipo'), el('th',{},'Responsable'))));
    const tb = el('tbody');
    for (const f of asg.filas) {
      const e = state.equipos[f.equipoId] || {};
      tb.appendChild(el('tr', {},
        el('td', {}, e.carpeta || '—'),
        el('td', {}, (e.marca||'')+' '+(e.modelo||'')),
        el('td', {}, e.servicio||'—'),
        el('td', {}, f.tipo || '—'),
        el('td', {}, f.responsable || '(sin asignar)')
      ));
    }
    t.appendChild(tb);
    a.appendChild(t);
    root.appendChild(a);
  } else {
    root.appendChild(el('div', { class:'panel muted' }, 'Sin asignación cargada para este mes. R1: cuando no hay asignación, no se infiere responsable.'));
  }

  // técnicos oficiales
  const tp = el('div', { class:'panel' });
  tp.appendChild(el('h3', {}, 'Técnicos oficiales (Responsables_oficiales)'));
  const lista = el('div');
  for (const t of state.tecnicos) {
    lista.appendChild(el('div', { class:'flex' },
      el('span', {}, t.nombre),
      el('span', {class:'muted'}, t.activo === false ? '(inactivo)' : ''),
      el('button', { onclick: () => { t.activo = !(t.activo===false); saveState(); renderRoute(); } }, t.activo === false ? 'Activar' : 'Desactivar'),
      el('button', { class:'danger', onclick: () => { state.tecnicos.splice(state.tecnicos.indexOf(t),1); saveState(); renderRoute(); } }, 'Eliminar')
    ));
  }
  tp.appendChild(lista);
  const nuevo = el('input', { type:'text', placeholder:'Nombre del técnico' });
  tp.appendChild(el('div', { class:'flex', style:{marginTop:'8px'} }, nuevo, el('button', { onclick: () => {
    if (!nuevo.value.trim()) return;
    state.tecnicos.push({ id: uid(), nombre: nuevo.value.trim(), activo: true });
    saveState();
    renderRoute();
  }}, 'Agregar técnico')));
  root.appendChild(tp);

  return root;
}

function generarAsignacionCSV(mes) {
  const equipos = Object.values(state.equipos).filter(e => !e.isSlot && e.gridProgramada[mes]);
  if (!equipos.length) return toast('No hay equipos programados para ' + MESES[mes-1]);
  const rows = [['carpeta','inventario','serie','equipo','marca','modelo','servicio','unidad','ubicacion','tipo','responsable']];
  for (const e of equipos) {
    const tipo = e.gridProgramada[mes];
    const tipoLbl = tipo === 'X' ? 'Programada' : tipo === 'R' ? 'Reprogramada' : tipo === 'RA' ? 'Reprog. año anterior' : tipo === 'PM' ? 'Puesta en marcha' : tipo;
    rows.push([e.carpeta, e.inventario, e.serie, e.familia, e.marca, e.modelo, e.servicio, e.unidad, e.ubicacion, tipoLbl, '']);
  }
  // Anexar lista de técnicos como instrucciones
  rows.push([]);
  rows.push(['# Técnicos oficiales (copiar al dropdown del editor):']);
  for (const t of state.tecnicos.filter(t => t.activo !== false)) rows.push([t.nombre]);
  const fn = 'asignacion-'+state.meta.anio+'-'+String(mes).padStart(2,'0')+'.csv';
  downloadCSV(rows, fn);
  // registrar
  const key = state.meta.anio + '-' + String(mes).padStart(2,'0');
  state.asignaciones[key] = state.asignaciones[key] || { generadoEn: nowIso(), cargadoEn: null, filas: equipos.map(e => ({ equipoId: e.id, tipo: e.gridProgramada[mes], responsable: state.asignaciones[key]?.filas?.find(f=>f.equipoId===e.id)?.responsable || '' })) };
  state.asignaciones[key].generadoEn = nowIso();
  saveState();
}

async function cargarAsignacionCSV(file) {
  const text = await file.text();
  const lines = text.split(/\r?\n/).filter(l => l.length);
  if (!lines.length) return toast('Archivo vacío');
  const sep = lines[0].includes(';') ? ';' : ',';
  const header = lines[0].split(sep).map(h => h.replace(/^"|"$/g,'').trim().toLowerCase());
  const idxCarpeta = header.indexOf('carpeta');
  const idxSerie = header.indexOf('serie');
  const idxInv = header.indexOf('inventario');
  const idxResp = header.indexOf('responsable');
  if (idxResp < 0) return toast('No se encontró columna "responsable"');
  // intentar deducir mes desde nombre del archivo
  const mtch = file.name.match(/(\d{4})[-_](\d{2})/);
  const anio = mtch ? +mtch[1] : state.meta.anio;
  const mes = mtch ? +mtch[2] : (new Date().getMonth()+1);
  const key = anio + '-' + String(mes).padStart(2,'0');
  const filas = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map(c => c.replace(/^"|"$/g,'').trim());
    if (cols[0]?.startsWith('#')) continue;
    const carp = cols[idxCarpeta], serie = cols[idxSerie], inv = cols[idxInv];
    const eq = Object.values(state.equipos).find(e =>
      (serie && lower(e.serie) === lower(serie)) ||
      (inv && lower(e.inventario) === lower(inv)) ||
      (carp && lower(e.carpeta) === lower(carp))
    );
    if (eq) filas.push({ equipoId: eq.id, tipo: eq.gridProgramada[mes] || '', responsable: cols[idxResp] });
  }
  state.asignaciones[key] = { generadoEn: state.asignaciones[key]?.generadoEn || nowIso(), cargadoEn: nowIso(), filas };
  addGlobalEvent('asignacion_cargada', 'Asignación de ' + MESES[mes-1] + ' ' + anio + ' cargada (' + filas.length + ' filas)');
  saveState();
  toast('Asignación de ' + MESES[mes-1] + ' cargada.');
  renderRoute();
}

/* ---- Contactos ---- */
function renderContactos() {
  const root = el('div');
  const head = el('div', {class:'panel'});
  head.appendChild(el('h2', {}, 'Agenda institucional de contactos'));
  const filt = el('input', { type:'text', placeholder:'Buscar servicio…', oninput: (e) => refresh(e.target.value) });
  head.appendChild(filt);
  root.appendChild(head);
  const contenido = el('div');
  root.appendChild(contenido);

  function refresh(q='') {
    contenido.innerHTML = '';
    const total = state.servicios.length;
    let cargados = 0;
    for (const s of state.servicios) {
      const c = state.contactos[s] || (state.contactos[s] = { supervisor:{}, encargado:{}, jefe:{}, notas:'' });
      const tieneAlguno = ['supervisor','encargado','jefe'].some(r => c[r]?.correo || c[r]?.nombre);
      if (tieneAlguno) cargados++;
      if (q && !s.toLowerCase().includes(q.toLowerCase())) continue;
      const p = el('div', { class:'panel' });
      p.appendChild(el('h3', {}, s));
      const grid = el('div', { class:'form-grid' });
      for (const rol of ['supervisor','encargado','jefe']) {
        const sub = el('div');
        sub.appendChild(el('strong', {}, rol[0].toUpperCase() + rol.slice(1)));
        const obj = c[rol] = c[rol] || {};
        ['nombre','apellido','correo','anexo','celular'].forEach(f => {
          const inp = el('input', { type:'text', placeholder: f, value: obj[f]||'', oninput: (ev) => { obj[f] = ev.target.value; saveState(); } });
          sub.appendChild(inp);
        });
        grid.appendChild(sub);
      }
      p.appendChild(grid);
      const notas = el('textarea', { placeholder:'Notas del servicio…', oninput: (e) => { c.notas = e.target.value; saveState(); }}, c.notas||'');
      p.appendChild(notas);
      p.appendChild(el('div', { class:'flex' },
        el('button', { onclick: () => {
          const correos = ['supervisor','encargado','jefe'].map(r => c[r]?.correo).filter(Boolean).join('; ');
          navigator.clipboard.writeText(correos); toast('Correos copiados: ' + correos);
        }}, 'Copiar correos'),
        el('button', { onclick: () => generarInforme(s)}, 'Generar informe del servicio')
      ));
      contenido.appendChild(p);
    }
    head.appendChild(el('div', {class:'muted'}, 'Completitud: ' + cargados + ' / ' + total));
  }
  refresh();
  return root;
}

function generarInforme(servicio) {
  const eqs = Object.values(state.equipos).filter(e => !e.isSlot && e.servicio === servicio);
  const mes = new Date().getMonth() + 1;
  const programados = eqs.filter(e => e.gridProgramada[mes]);
  const ejecutadas = programados.filter(e => e.gridEjecutada[mes] === 'SI');
  const causales = programados.filter(e => /^C[1-8]$/.test(e.gridEjecutada[mes] || ''));
  const w = window.open('', '_blank');
  if (!w) return toast('Bloqueador impide abrir el informe.');
  const css = `body{font-family:Arial;font-size:11pt;padding:24px;} h1{font-size:14pt;} table{width:100%;border-collapse:collapse;} th,td{border:1px solid #aaa;padding:4px;text-align:left;} th{background:#eee;}`;
  let html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Informe ${servicio} ${MESES[mes-1]}</title><style>${css}</style></head><body>`;
  html += `<h1>Informe mensual · ${servicio}</h1>`;
  html += `<p>${MESES[mes-1]} ${state.meta.anio} — Subdepartamento Equipamiento Clínico HHHA</p>`;
  html += `<table><tr><th>Equipos del servicio</th><td>${eqs.length}</td><th>Programados ${MESES_ABREV[mes-1]}</th><td>${programados.length}</td></tr>`;
  html += `<tr><th>Ejecutadas</th><td>${ejecutadas.length}</td><th>Causales</th><td>${causales.length}</td></tr></table>`;
  html += `<h3>Detalle</h3><table><tr><th>Equipo</th><th>Serie</th><th>Resultado</th><th>Observaciones</th></tr>`;
  for (const e of programados) {
    const r = (e.historial||[]).map(rid => state.registros[rid]).find(r => r && +r.mesContable === mes && r.anio === state.meta.anio);
    html += `<tr><td>${(e.marca||'')+' '+(e.modelo||'')}</td><td>${e.serie||'—'}</td><td>${r?.resultado||'—'}</td><td>${r?.observaciones||''}</td></tr>`;
  }
  html += '</table>';
  html += `<div class="no-print" style="margin-top:24px;"><button onclick="window.print()">Imprimir</button></div>`;
  html += '</body></html>';
  w.document.write(html); w.document.close();
  rec.log('informe_generado', { servicio, mes });
}

/* ---- Reportes ---- */
function renderReportes() {
  const root = el('div');
  root.appendChild(el('div', {class:'panel'},
    el('h2', {}, 'Reportes del parque'),
    el('p', {}, 'Vistas filtrables del estado global. (Esqueleto — se ampliará con filtros y exportación.)'),
    el('div', { class:'flex' },
      el('button', { onclick: () => reporte('st') }, 'Equipos en Servicio Técnico'),
      el('button', { onclick: () => reporte('no') }, 'Equipos No Operativos'),
      el('button', { onclick: () => reporte('alerta') }, 'Equipos con alerta 30 días'),
      el('button', { onclick: () => reporte('atrasadas') }, 'MP atrasadas mes actual')
    )
  ));
  const out = el('div', { id: 'reportOut' });
  root.appendChild(out);

  function reporte(k) {
    const mes = new Date().getMonth() + 1;
    let list = [];
    if (k === 'st') list = Object.values(state.equipos).filter(e => e.estado === 'Servicio Técnico');
    if (k === 'no') list = Object.values(state.equipos).filter(e => e.estado === 'No Operativo');
    if (k === 'alerta') list = Object.values(state.equipos).filter(e => alerta30(e.id));
    if (k === 'atrasadas') list = Object.values(state.equipos).filter(e => !e.isSlot && e.gridProgramada[mes] && !e.gridEjecutada[mes]);
    out.innerHTML = '';
    const p = el('div', { class:'panel' });
    p.appendChild(el('h3', {}, 'Resultados: ' + list.length));
    const t = el('table');
    t.appendChild(el('thead', {}, el('tr', {}, el('th',{},'Carpeta'), el('th',{},'Familia'), el('th',{},'Servicio'), el('th',{},'Marca/Modelo'), el('th',{},'Serie'), el('th',{},'Estado'))));
    const tb = el('tbody');
    for (const e of list) tb.appendChild(el('tr', { onclick: () => location.hash = '#/equipo/'+e.id },
      el('td',{},e.carpeta||'—'), el('td',{},e.familia||'—'), el('td',{},e.servicio||'—'),
      el('td',{}, (e.marca||'')+' '+(e.modelo||'')), el('td',{}, e.serie||'—'), el('td',{}, e.estado)
    ));
    t.appendChild(tb);
    p.appendChild(t);
    out.appendChild(p);
  }
  return root;
}

/* =================================================================
   10. ROUTER
   ================================================================= */

function renderRoute() {
  const hash = location.hash || '#/inventario';
  $$('#nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === hash || hash.startsWith(a.getAttribute('href'))));
  const app = $('#app');
  app.innerHTML = '';
  if (!Object.keys(state.equipos).length) {
    app.appendChild(renderEmpty());
    return;
  }
  if (hash.startsWith('#/equipo/')) app.appendChild(renderEquipo(hash.slice('#/equipo/'.length)));
  else if (hash.startsWith('#/dashboard')) app.appendChild(renderDashboard());
  else if (hash.startsWith('#/pendientes')) app.appendChild(renderPendientes());
  else if (hash.startsWith('#/asignacion')) app.appendChild(renderAsignacion());
  else if (hash.startsWith('#/contactos')) app.appendChild(renderContactos());
  else if (hash.startsWith('#/reportes')) app.appendChild(renderReportes());
  else app.appendChild(renderInventario());
}

function route(hash) { location.hash = hash; }
window.addEventListener('hashchange', renderRoute);

/* =================================================================
   11. WIRING DE TOPBAR
   ================================================================= */

$('#btnLoadMaster').addEventListener('click', () => $('#filePickerMaster').click());
$('#filePickerMaster').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  await loadMaestroFromFile(f);
});

$('#btnExportState').addEventListener('click', () => {
  const ts = new Date().toISOString().replace(/[:.]/g,'-');
  downloadJSON(snapshotState(), 'pmp-respaldo-' + ts + '.json');
  toast('Respaldo descargado.');
});

$('#btnImportState').addEventListener('click', () => $('#filePickerState').click());
$('#filePickerState').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const ok = await confirmAsync('Importar este respaldo reemplazará el estado actual del sistema. ¿Continuar?', { danger:true });
  if (!ok) return;
  try {
    const text = await f.text();
    const data = JSON.parse(text);
    Object.keys(state).forEach(k => delete state[k]);
    Object.assign(state, data);
    saveState();
    toast('Respaldo importado.');
    renderRoute();
  } catch (err) {
    alert('No se pudo importar: ' + err.message);
  }
});

$('#btnWipe').addEventListener('click', async () => {
  const ok = await confirmAsync('¿Borrar TODOS los datos cargados? Esta acción es irreversible. Se recomienda exportar un respaldo antes.', { danger:true });
  if (!ok) return;
  const ok2 = await confirmAsync('Confirmar nuevamente: borrar completamente el sistema.', { danger:true });
  if (!ok2) return;
  wipeState();
  toast('Sistema reiniciado.');
  renderRoute();
});

$('#btnRec').addEventListener('click', () => {
  if (rec.active) rec.stop();
  else rec.start();
});

// Picker para CSV de asignación (creado dinámicamente)
const filePickerAsig = el('input', { type:'file', id:'filePickerAsig', accept:'.csv', style:'display:none' });
document.body.appendChild(filePickerAsig);
filePickerAsig.addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  await cargarAsignacionCSV(f);
});

/* =================================================================
   12. BOOT
   ================================================================= */

loadState();
if (!location.hash) location.hash = '#/inventario';
renderRoute();

})();
