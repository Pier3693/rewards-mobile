// ══════════════════════════════════════════════════
//  Revisión de desborde horizontal
//
//  Recorre todas las pantallas en un Chrome sin ventana, a
//  ancho de iPhone (375 y 393 px), y confirma que nada es
//  más ancho que la pantalla: scrollWidth === clientWidth,
//  y ningún elemento se sale por los lados.
//
//  Sin dependencias: maneja el Chrome local por el
//  protocolo de DevTools con el WebSocket de Node 22.
//  Las pantallas con sesión se prueban sin tocar Apps
//  Script: /api/gs se responde con datos de mentira, con
//  textos largos a propósito.
//
//  Uso:
//    npm run build && npm start      (en otra terminal)
//    npm run revisar:desborde
//    npm run revisar:desborde -- --sin-seguro
//      (desactiva el overflow-x: clip de html/body para ver
//       la causa en vez de taparla)
//
//  Variables: BASE_URL (por defecto http://localhost:3000),
//  CHROME_PATH, SALIDA (carpeta de las capturas) y PANTALLAS
//  (solo esas, separadas por coma: PANTALLAS=mapa,mapa-hoja).
// ══════════════════════════════════════════════════

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const SALIDA = process.env.SALIDA || join(tmpdir(), 'rw-desborde');
const SIN_SEGURO = process.argv.includes('--sin-seguro');
const PUERTO = 9333;

const CHROMES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const VIEWPORTS = [
  { ancho: 360, alto: 800 }, // Samsung A14, A15 y A17
  { ancho: 375, alto: 667 }, // iPhone SE
  { ancho: 393, alto: 852 }, // iPhone con Dynamic Island
];
const TEMAS = ['light', 'dark'];

const UA_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

// ── Datos de mentira, con textos largos a propósito ──

const LARGO = 'Supermercados Nacionales Plaza Vea Express Gran Mercado del Sur';
const DIRECCION = 'Avenida Alfredo Benavides 5440, Urbanización Las Gardenias, Santiago de Surco';
const OBSERVACION =
  'El encargado pidió revisar https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/view?usp=sharing antes de la próxima visita y dejar el material POP completo.';
const CORREO = 'capacitador.de.campo.con.correo.muy.largo@rewardsperu.com';
/** Material POP "No permite" con un motivo Otro largo (Otro es lo que no es de la lista). */
const POP_NO_PERMITE =
  'No Permite - El administrador del centro comercial solo autoriza material en la vitrina principal y pide una carta firmada por la marca con quince días de anticipación';

const parada = (id, local, campos = {}) => ({
  id_asignacion: id,
  comercio: LARGO,
  mall_puerta: 'Jockey Plaza Centro Comercial Shopping Center',
  direccion: DIRECCION,
  distrito: 'Santiago de Surco',
  motivo: 'Visita',
  status: 'Pendiente',
  resultado: '',
  indicaciones: 'Preguntar por el administrador de turno y revisar el POS de la caja principal',
  hora: '10:30',
  hora_fin: '',
  estado: '',
  meet_link: '',
  id_local: local,
  beneficios: '6 PSI',
  ...campos,
});

const local = (id) => ({
  id_local: id,
  tipo: 'CC',
  comercio: LARGO,
  mall_puerta: 'Jockey Plaza Centro Comercial Shopping Center',
  direccion: DIRECCION,
  distrito: 'Santiago de Surco',
  kam: 'Kam Responsable Con Nombre Completo',
  psi: 'Si',
  puntos_bbva: '',
  procesador_pos: 'Niubiz',
  codigo_openpay: 'OP-1234567890123456',
  codigo_niubiz: '1234567890123456789',
  // Los cuatro códigos: un chip por cada uno en la tarjeta del registro.
  codigo_izipay: 'IZ-000111222333',
  codigo_culqi: 'CQ-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  beneficios: 'Descuento de 20% con tarjeta, 2x1 los martes y puntos dobles en fechas especiales',
  material_pop: POP_NO_PERMITE,
  contacto_nombre: 'Rosa María Fernández de los Santos',
  contacto_cel: '987654321',
  ultima_visita: '20/10/2026 10:00',
  ultimo_status: 'Incidencia',
  ultima_observacion: '[Falta material POP] ' + OBSERVACION,
  ultimo_cap: 'Capacitador De Campo',
  ultimo_motivo: 'Branding',
});

const hoy = new Date();
const fechaTexto = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const fechaHoy = fechaTexto(hoy);
/** Dentro de `n` días, para las rutas próximas. */
const fechaEn = (n) => fechaTexto(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n));

/**
 * La foto de perfil de prueba: el ícono de la app, servido en lugar de la
 * miniatura de Drive, para no depender de la red.
 */
const FOTO_PERFIL = 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz012345&sz=w320';
const PNG_FOTO = readFileSync(join(process.cwd(), 'public', 'icon-192.png')).toString('base64');

/** 1×1 transparente. */
const PNG_VACIO =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';

const RESPUESTAS = {
  // Mañana y dentro de 4 días: el selector de días y su ruta de solo lectura.
  getAsignacionesProximas: {
    ok: true,
    data: {
      dias: [
        {
          fecha: fechaEn(1),
          pendientes: [
            parada('ASG-11', 'PC-0001', { hora: '09:00', kam: 'KAM RESPONSABLE CON NOMBRE COMPLETO', lat: -12.1211, lng: -77.0297, geo_estado: 'OK' }),
            parada('ASG-12', 'CC-0003', { motivo: 'Capacitación Presencial', hora: '11:00', hora_fin: '12:30', estado: 'rango', lat: -12.0886, lng: -77.0158, geo_estado: 'OK' }),
          ],
          completadas: [],
          total: 2,
        },
        {
          fecha: fechaEn(4),
          pendientes: [
            parada('ASG-21', 'CC-0002', { motivo: 'Branding', estado: 'flexible', hora: '' }),
            parada('ASG-22', 'PC-0003', { hora: '15:00', lat: -12.1105, lng: -77.0352, geo_estado: 'OK' }),
            parada('ASG-23', 'CC-0004', { motivo: 'Capacitación Virtual', hora: '16:00', meet_link: 'meet.google.com/abc-defg-hij' }),
          ],
          completadas: [],
          total: 3,
        },
      ],
    },
  },
  getAsignacionesDia: {
    ok: true,
    data: {
      fecha: fechaHoy,
      pendientes: [
        // Coordenadas en dos de las tres, para el mapa.
        parada('ASG-1', 'PC-0001', { lat: -12.1211, lng: -77.0297, geo_estado: 'OK' }),
        parada('ASG-2', 'CC-0002', { motivo: 'Capacitación Virtual', meet_link: 'meet.google.com/abc-defg-hij', hora: '12:00', hora_fin: '13:00', estado: 'rango' }),
        parada('ASG-3', 'CC-0003', {
          motivo: 'Branding',
          hora: '15:00',
          hora_fin: '16:30',
          estado: 'rango',
          mall_puerta: 'Puerta Calle',
          direccion: 'Cal. Libertad Nro. 130 (1Er Piso)',
          lat: -12.0886,
          lng: -77.0158,
          geo_estado: 'Aproximado',
        }),
        // En el mismo mall que ASG-1: el mapa las agrupa.
        parada('ASG-4', 'CC-0004', { motivo: 'Capacitación Presencial', hora: '11:00', lat: -12.1211, lng: -77.0297, geo_estado: 'OK' }),
      ],
      completadas: [
        parada('ASG-0', 'PC-0009', { status: 'Completado', resultado: 'Incidencia', hora: '09:00', lat: -12.1105, lng: -77.0352, geo_estado: 'OK' }),
      ],
      total: 5,
    },
  },
  getAutocompletado: (cuerpo) => ({ ok: true, data: local(cuerpo.id_local || 'PC-0001') }),
  // Una etiqueta de visita de cada tipo: hace unos días, hoy (en verde,
  // junto a la de incidencia) y nunca.
  buscarComercio: {
    ok: true,
    data: [
      local('PC-0001'),
      { ...local('CC-0002'), ultima_visita: `${fechaHoy} 15:26` },
      { ...local('PC-0003'), ultima_visita: '', ultimo_status: '' },
    ],
  },
  getMisVisitas: {
    ok: true,
    data: [
      {
        id_visita: 'v-1',
        fecha: `${fechaHoy} 10:45`,
        id_local: 'PC-0001',
        comercio: LARGO,
        mall_puerta: 'Puerta Calle',
        direccion: DIRECCION,
        motivo: 'Capacitación Presencial',
        status: 'Incidencia',
        observacion: '[Falta material POP] ' + OBSERVACION,
        fotos: 'https://drive.google.com/file/d/AbCdEf123/view, https://drive.google.com/file/d/GhIjKl456/view',
        // Los datos del local, para abrirla en Editar visita.
        kam: 'Kam Responsable Con Nombre Completo',
        procesador: 'NI, Culqi',
        cod_niubiz: '1234567890123456789',
        cod_culqi: 'CQ-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
        beneficios: '6 PSI, Puntos BBVA, Descuento de 20% con tarjeta los martes',
        material_pop: 'Permite',
        contacto: 'Rosa María Fernández de los Santos',
        celular: '01 123 4567',
      },
      {
        id_visita: '',
        fecha: '20/10/2026 16:10',
        id_local: 'CC-0002',
        comercio: LARGO,
        mall_puerta: 'Jockey Plaza Centro Comercial Shopping Center',
        direccion: DIRECCION,
        motivo: 'Branding',
        status: 'No existe',
        observacion: '',
        fotos: '2 foto(s) - no se pudieron subir',
      },
    ],
  },
  getTradeList: { ok: true, data: ['Trade Marketing Con Un Nombre Bastante Largo', 'Otro'] },
  registrarVisita: { ok: true, data: { fotos: 0 } },
  registrarCampana: { ok: true },
};

function respuestaPara(cuerpo) {
  const r = RESPUESTAS[cuerpo.action];
  if (!r) return { ok: true, data: [] };
  return typeof r === 'function' ? r(cuerpo) : r;
}

// ── Protocolo de DevTools, mínimo ────────────────

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pendientes = new Map();
    this.oyentes = [];
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pendientes.has(m.id)) {
        const { resolver, rechazar } = this.pendientes.get(m.id);
        this.pendientes.delete(m.id);
        if (m.error) rechazar(new Error(`${m.error.message} (${m.error.code})`));
        else resolver(m.result);
      } else if (m.method) {
        for (const o of this.oyentes) o(m);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolver, rechazar) => this.pendientes.set(id, { resolver, rechazar }));
  }
  on(fn) {
    this.oyentes.push(fn);
  }
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Cierra Chrome y todos sus procesos hijos. */
function cerrarChrome(proceso) {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(proceso.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    proceso.kill();
  }
}

async function abrirChrome() {
  const ruta = CHROMES.find((c) => existsSync(c));
  if (!ruta) throw new Error('No encontré Chrome. Pon su ruta en CHROME_PATH.');
  const perfil = mkdtempSync(join(tmpdir(), 'rw-chrome-'));
  const proceso = spawn(
    ruta,
    ['--headless=new', `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${perfil}`, '--no-first-run', '--disable-gpu', 'about:blank'],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 50; i++) {
    try {
      const v = await (await fetch(`http://127.0.0.1:${PUERTO}/json/version`)).json();
      const ws = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((r, x) => {
        ws.addEventListener('open', r);
        ws.addEventListener('error', x);
      });
      return { cdp: new Cdp(ws), proceso, ws };
    } catch {
      await esperar(200);
    }
  }
  cerrarChrome(proceso);
  throw new Error('Chrome no abrió el puerto de depuración.');
}

/** Una pestaña aislada (su propio localStorage) con el celular emulado. */
async function nuevaPestana(cdp, { ancho, alto }, tema) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext');
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);

  await s('Page.enable');
  // Un diálogo abierto (confirm, beforeunload) deja a la página sin
  // responder y la revisión esperando para siempre: se acepta solo.
  cdp.on((m) => {
    if (m.sessionId === sessionId && m.method === 'Page.javascriptDialogOpening') {
      s('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  });
  await s('Runtime.enable');
  await s('Network.enable');
  // Sin service worker: así /api/gs llega siempre a la intercepción.
  await s('Network.setBypassServiceWorker', { bypass: true });
  await s('Emulation.setDeviceMetricsOverride', { width: ancho, height: alto, deviceScaleFactor: 3, mobile: true });
  await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s('Emulation.setUserAgentOverride', { userAgent: UA_IPHONE });
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] });

  // /api/gs con datos de mentira.
  // Los mosaicos del mapa, con un PNG vacío: la prueba no pide nada a OpenStreetMap.
  await s('Fetch.enable', {
    patterns: [{ urlPattern: '*/api/gs*' }, { urlPattern: '*tile.openstreetmap.org*' }, { urlPattern: '*drive.google.com/thumbnail*' }],
  });
  cdp.on(async (m) => {
    if (m.sessionId !== sessionId || m.method !== 'Fetch.requestPaused') return;
    if (m.params.request.url.includes('drive.google.com/thumbnail')) {
      await s('Fetch.fulfillRequest', {
        requestId: m.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'image/png' }],
        body: PNG_FOTO,
      }).catch(() => {});
      return;
    }
    if (m.params.request.url.includes('tile.openstreetmap.org')) {
      await s('Fetch.fulfillRequest', {
        requestId: m.params.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'image/png' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: PNG_VACIO,
      }).catch(() => {});
      return;
    }
    let cuerpo = {};
    try {
      cuerpo = JSON.parse(m.params.request.postData || '{}');
    } catch {
      /* sin cuerpo */
    }
    const body = Buffer.from(JSON.stringify(respuestaPara(cuerpo))).toString('base64');
    await s('Fetch.fulfillRequest', {
      requestId: m.params.requestId,
      responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body,
    }).catch(() => {});
  });

  if (SIN_SEGURO) {
    // Se quita el overflow-x: clip de html/body para ver la causa real.
    await s('Page.addScriptToEvaluateOnNewDocument', {
      source: `document.addEventListener('DOMContentLoaded', () => {
        const e = document.createElement('style');
        e.textContent = 'html, body { overflow-x: visible !important; }';
        document.head.appendChild(e);
      });`,
    });
  }

  const evaluar = async (expresion) => {
    const r = await s('Runtime.evaluate', { expression: expresion, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error en la página');
    return r.result.value;
  };

  const ir = async (ruta, ms = 1500) => {
    const cargada = new Promise((r) => {
      const fn = (m) => {
        if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') r();
      };
      cdp.on(fn);
    });
    await s('Page.navigate', { url: BASE + ruta });
    await Promise.race([cargada, esperar(15000)]);
    await esperar(ms);
  };

  const captura = async (nombre) => {
    const { data } = await s('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(SALIDA, `${nombre}.png`), Buffer.from(data, 'base64'));
  };

  const cerrar = () => cdp.send('Target.disposeBrowserContext', { browserContextId });

  /** Ubicación simulada, con el permiso ya concedido (sin el aviso del sistema). */
  const ubicar = async (latitude, longitude) => {
    await cdp.send('Browser.grantPermissions', { permissions: ['geolocation'], origin: BASE, browserContextId });
    await s('Emulation.setGeolocationOverride', { latitude, longitude, accuracy: 20 });
  };

  return { evaluar, ir, captura, cerrar, ubicar };
}

// ── Lo que se mide en cada pantalla ──────────────

/** Con DIAGNOSTICO=1 se listan TODOS los que se salen, también los de tamaño 0 o dentro de un scroll. */
const DIAGNOSTICO = process.env.DIAGNOSTICO === '1';

const MEDIR = `(() => {
  const cw = document.documentElement.clientWidth;
  const dentroDeScroll = (e) => {
    for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
    }
    return false;
  };
  const describir = (e) => {
    const c = typeof e.className === 'string' ? e.className : (e.className && e.className.baseVal) || '';
    return e.tagName.toLowerCase() + (c ? '.' + c.trim().split(/\\s+/).slice(0, 6).join('.') : '');
  };
  const todos = ${DIAGNOSTICO};
  const malos = [];
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (!todos && (!r.width || !r.height)) continue;
    if (r.right <= cw + 1 && r.left >= -1) continue;
    if (!todos && dentroDeScroll(e)) continue;
    malos.push({
      elemento: describir(e),
      sobraDerecha: Math.round(r.right - cw),
      sobraIzquierda: Math.round(-r.left),
      fijo: getComputedStyle(e).position === 'fixed',
      texto: (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 50),
      ancho: Math.round(r.width),
      enScroll: dentroDeScroll(e),
    });
  }
  // Texto que se sale de su caja (una URL o un correo sin espacios): la
  // caja mide lo que debe, pero su contenido no, y eso ensancha la página.
  for (const e of document.querySelectorAll('body *')) {
    if (e.scrollWidth <= e.clientWidth + 1 || !e.clientWidth) continue;
    const o = getComputedStyle(e).overflowX;
    if (o !== 'visible') continue;
    if (dentroDeScroll(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.left + e.scrollWidth <= cw + 1) continue;
    malos.push({
      elemento: describir(e) + ' [texto que se sale]',
      sobraDerecha: Math.round(r.left + e.scrollWidth - cw),
      sobraIzquierda: 0,
      fijo: getComputedStyle(e).position === 'fixed',
      texto: (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 50),
      ancho: e.scrollWidth,
      enScroll: false,
    });
  }

  const html = document.documentElement;
  // ¿Lo provocan los elementos fijos? Un fijo con inset-x-0 se estira al
  // ancho del layout, que crece si OTRA cosa desborda: así se separa la
  // causa del síntoma.
  const fijos = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed');
  const antes = fijos.map((e) => e.style.display);
  fijos.forEach((e) => (e.style.display = 'none'));
  const sinFijos = html.scrollWidth;
  fijos.forEach((e, i) => (e.style.display = antes[i]));
  // Y cada fijo por separado.
  const porFijo = [];
  for (const f of fijos) {
    const d = f.style.display;
    fijos.forEach((e) => { if (e !== f) e.style.display = 'none'; });
    const ancho = html.scrollWidth;
    fijos.forEach((e, i) => (e.style.display = antes[i]));
    f.style.display = d;
    if (ancho > cw) porFijo.push({ elemento: describir(f), scroll: ancho, anchoPropio: Math.round(f.scrollWidth) });
  }
  return {
    cw,
    scrollHtml: html.scrollWidth,
    scrollBody: document.body.scrollWidth,
    sinFijos,
    porFijo,
    malos,
  };
})()`;

const clicPorTexto = (texto) => `(() => {
  const b = [...document.querySelectorAll('button, a, label')].find((x) => (x.textContent || '').includes(${JSON.stringify(texto)}));
  if (b) b.click();
  return !!b;
})()`;

const escribir = (selector, valor) => `(() => {
  const i = document.querySelector(${JSON.stringify(selector)});
  if (!i) return false;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  set.call(i, ${JSON.stringify(valor)});
  i.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`;

const SESION = `(() => {
  localStorage.setItem('rw_token', 'prueba.desborde');
  localStorage.setItem('rw_user', JSON.stringify({ nombre: 'Capacitador De Campo Con Nombre Largo', correo: ${JSON.stringify(CORREO)}, rol: 'CAP' }));
  localStorage.setItem('rw_aviso_instalar', '1');
  return true;
})()`;

/** La misma sesión, con foto de perfil. */
const SESION_CON_FOTO = `(() => {
  localStorage.setItem('rw_token', 'prueba.desborde');
  localStorage.setItem('rw_user', JSON.stringify({ nombre: 'Capacitador De Campo Con Nombre Largo', correo: ${JSON.stringify(CORREO)}, rol: 'CAP', foto: ${JSON.stringify(FOTO_PERFIL)} }));
  localStorage.setItem('rw_aviso_instalar', '1');
  return true;
})()`;

/**
 * Con `existe` = false es el flujo "No existe": se salta el paso 2 y el
 * paso 3 muestra el aviso en vez del resultado.
 */
const borrador = (paso, existe = true) => `(() => {
  localStorage.setItem('rw_borrador_PC-0001_ASG-1', JSON.stringify({
    idVisita: 'v-desborde-' + ${paso} + '-' + ${existe},
    paso: ${paso},
    existe: ${existe},
    motivo: 'Visita',
    status: 'Incidencia',
    tipoIncidencia: 'Falta material POP',
    contacto: 'Rosa María Fernández de los Santos',
    // Ni celular ni fijo: el aviso ámbar, que no impide seguir.
    celular: '(01)76655945',
    // Formatos viejos: los cuatro procesadores, uno que no es de la lista
    // y un Otro largo, para ver los chips y todos los códigos a la vez.
    procesador: 'NI, op / Izipay, PagoEfectivoConUnNombreMuyLargoSinEspacios',
    cod_openpay: 'OP-1234567890123456',
    cod_niubiz: '1234567890123456789',
    cod_izipay: 'IZ-000111222333',
    cod_culqi: 'CQ-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    beneficios: '6 PSI, Puntos BBVA, promo cuenta sueldo, Descuento de 20% con tarjeta los martes y jueves',
    // Con motivo: sin él no deja seguir ni guardar (y no habría confirmación).
    material_pop: ${JSON.stringify(POP_NO_PERMITE)},
    observacion: ${JSON.stringify(OBSERVACION)},
    guardadoEn: Date.now(),
  }));
  return true;
})()`;

/** Las pantallas, en orden. Cada una deja la página lista para medir. */
const PANTALLAS = [
  { nombre: 'login', pasos: async (p) => p.ir('/login') },
  { nombre: 'offline', pasos: async (p) => p.ir('/offline') },
  {
    nombre: 'hoy',
    pasos: async (p) => {
      await p.evaluar(SESION);
      await p.ir('/hoy', 2500);
    },
  },
  {
    nombre: 'registrar-buscar',
    pasos: async (p) => {
      await p.ir('/registrar');
      await p.evaluar(escribir('input', 'plaza vea'));
      await esperar(1500);
    },
  },
  { nombre: 'detalle', pasos: async (p) => p.ir('/local/PC-0001', 2500) },
  { nombre: 'registro-paso1', pasos: async (p) => p.ir('/visita/PC-0001?asg=ASG-1', 2500) },
  {
    nombre: 'registro-paso2',
    pasos: async (p) => {
      await p.evaluar(borrador(2));
      await p.ir('/visita/PC-0001?asg=ASG-1', 2500);
      await p.evaluar(clicPorTexto('Continuar borrador'));
      await esperar(600);
    },
  },
  {
    // El mismo paso 2, abajo: material POP, beneficios y el texto de Otro.
    nombre: 'registro-paso2-otro',
    pasos: async (p) => {
      await p.evaluar(`(() => { const e = document.getElementById('beneficio-otro'); if (e) e.scrollIntoView({ block: 'center' }); return !!e; })()`);
      await esperar(400);
    },
  },
  {
    // El mismo paso 2: "No permite" con sus motivos y el texto largo de Otro.
    nombre: 'registro-paso2-pop',
    pasos: async (p) => {
      await p.evaluar(`(() => { const e = document.getElementById('motivo-pop-otro'); if (e) e.scrollIntoView({ block: 'center' }); return !!e; })()`);
      await esperar(400);
    },
  },
  {
    // Flujo "No existe": el paso 1 con "No" y el 2 omitido en la barra.
    nombre: 'registro-no-existe',
    pasos: async (p) => {
      await p.evaluar(borrador(1, false));
      await p.ir('/visita/PC-0001?asg=ASG-1', 2500);
      await p.evaluar(clicPorTexto('Continuar borrador'));
      await esperar(600);
    },
  },
  {
    // De ahí "Continuar" va directo al paso 3: el aviso y la evidencia.
    nombre: 'registro-no-existe-paso3',
    pasos: async (p) => {
      await p.evaluar(clicPorTexto('Continuar'));
      await esperar(600);
    },
  },
  {
    // Flujo "Sí": el paso 3 con el resultado (Incidencia y su tipo) arriba.
    nombre: 'registro-paso3',
    pasos: async (p) => {
      await p.evaluar(borrador(3));
      await p.ir('/visita/PC-0001?asg=ASG-1', 2500);
      await p.evaluar(clicPorTexto('Continuar borrador'));
      await esperar(600);
    },
  },
  {
    nombre: 'confirmacion',
    pasos: async (p) => {
      await p.evaluar(clicPorTexto('Guardar visita'));
      await esperar(2500);
    },
  },
  {
    nombre: 'registrar-campana',
    pasos: async (p) => {
      await p.ir('/registrar');
      await p.evaluar(clicPorTexto('Campaña'));
      await esperar(300);
      await p.evaluar(escribir('input', 'plaza vea'));
      await esperar(1500);
      await p.evaluar(`(() => {
        const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('Supermercados'));
        if (b) b.click();
        return !!b;
      })()`);
      await esperar(1200);
    },
  },
  { nombre: 'historial', pasos: async (p) => p.ir('/historial', 2500) },
  {
    nombre: 'historial-detalle',
    pasos: async (p) => {
      await p.evaluar(`(() => { const b = document.querySelector('main button.card'); if (b) b.click(); return !!b; })()`);
      await esperar(800);
    },
  },
  // Corregir la visita de hoy: el mismo formulario, con lo registrado.
  { nombre: 'registro-editar', pasos: async (p) => p.ir('/visita/PC-0001?editar=v-1', 3000) },
  {
    nombre: 'registro-editar-paso2',
    pasos: async (p) => {
      await p.evaluar(clicPorTexto('Continuar'));
      await esperar(500);
    },
  },
  {
    // Las 2 fotos que ya tiene, y espacio para 2 más.
    nombre: 'registro-editar-paso3',
    pasos: async (p) => {
      await p.evaluar(clicPorTexto('Continuar'));
      await esperar(500);
    },
  },
  { nombre: 'perfil', pasos: async (p) => p.ir('/perfil', 2500) },
  {
    nombre: 'mapa',
    // Pone su propia sesión: así sirve también con PANTALLAS=mapa.
    pasos: async (p) => {
      await p.ir('/login', 500);
      await p.evaluar(SESION);
      await p.ir('/mapa', 3000);
    },
  },
  {
    nombre: 'mapa-hoja',
    pasos: async (p) => {
      // La parada 5 va sola: la de la dirección con "1er" y la ubicación aproximada.
      await p.evaluar(`(() => { const m = document.querySelector('.leaflet-marker-icon[title^="5."]'); if (m) m.click(); return !!m; })()`);
      await esperar(1200);
    },
  },
  {
    nombre: 'mapa-grupo',
    pasos: async (p) => {
      await p.ir('/mapa', 3000);
      await p.evaluar(`(() => { const m = document.querySelector('.marcador--grupo')?.closest('.leaflet-marker-icon'); if (m) m.click(); return !!m; })()`);
      await esperar(1200);
    },
  },
  {
    // Sin permiso todavía: el mapa como antes y la tarjeta que invita a activarla.
    nombre: 'mapa-sin-ubicacion',
    pasos: async (p) => {
      await p.ir('/login', 500);
      await p.evaluar(SESION);
      await p.ir('/mapa', 3000);
    },
  },
  {
    // Con la ubicación: el orden sugerido, la línea y "Empieza por".
    nombre: 'mapa-ruta',
    pasos: async (p) => {
      await p.ubicar(-12.115, -77.025);
      await p.ir('/mapa', 3500);
    },
  },
  {
    nombre: 'mapa-orden',
    pasos: async (p) => {
      await p.evaluar(clicPorTexto('Ver orden'));
      await esperar(900);
    },
  },
  {
    // Hoy con las pestañas de los próximos días.
    nombre: 'hoy-selector',
    pasos: async (p) => {
      await p.ir('/login', 500);
      await p.evaluar(SESION);
      await p.ir('/hoy', 3000);
    },
  },
  {
    // Mañana: resumen y ruta de solo lectura.
    nombre: 'hoy-futuro',
    pasos: async (p) => {
      await p.evaluar(`(() => { const t = document.querySelectorAll('[role="tab"]')[1]; if (t) t.click(); return !!t; })()`);
      await esperar(600);
    },
  },
  {
    // La foto de perfil en Hoy y en Perfil (las de antes quedan sin foto).
    nombre: 'hoy-foto',
    pasos: async (p) => {
      await p.ir('/login', 500);
      await p.evaluar(SESION_CON_FOTO);
      await p.evaluar(`sessionStorage.removeItem('rw_dia_elegido'), true`);
      await p.ir('/hoy', 3000);
    },
  },
  { nombre: 'perfil-foto', pasos: async (p) => p.ir('/perfil', 2500) },
  {
    // El detalle de un local abierto desde una parada de mañana: sin registrar.
    nombre: 'detalle-futuro',
    pasos: async (p) => p.ir(`/local/PC-0001?dia=${fechaEn(1).replace(/\//g, '-')}`, 2500),
  },
  {
    // El Mapa sigue el día elegido en Hoy. Va al final: deja elegido mañana.
    nombre: 'mapa-futuro',
    pasos: async (p) => p.ir('/mapa', 3500),
  },
];

/**
 * El grupo del mapa: una píldora con ícono de capas, que se lee
 * "N paradas" y se toca con 44 px como mínimo.
 */
const MEDIR_GRUPO = `(() => {
  const pildora = document.querySelector('.marcador--grupo');
  if (!pildora) return ['no hay grupo'];
  const problemas = [];
  const zona = pildora.closest('.leaflet-marker-icon');
  const nombre = zona?.getAttribute('aria-label') || '';
  if (!/^\\d+ paradas$/.test(nombre)) problemas.push('aria-label «' + nombre + '»');
  if (!pildora.querySelector('svg')) problemas.push('sin ícono de capas');
  const r = pildora.getBoundingClientRect();
  if (r.width <= r.height) problemas.push('no es píldora (' + Math.round(r.width) + '×' + Math.round(r.height) + ')');
  const z = zona.getBoundingClientRect();
  if (z.width < 43.5 || z.height < 43.5) problemas.push('zona tocable ' + Math.round(z.width) + '×' + Math.round(z.height));
  return problemas;
})()`;

/**
 * En el mapa, la barra de abajo no puede tapar la atribución ni la ficha
 * de "sin ubicación", y los botones tienen que medir 44 px.
 */
const MEDIR_MAPA = `(() => {
  const barra = document.querySelector('nav')?.getBoundingClientRect();
  const problemas = [];
  const debajo = (sel, nombre) => {
    const e = document.querySelector(sel);
    if (!e) return problemas.push('falta ' + nombre);
    const r = e.getBoundingClientRect();
    if (barra && r.bottom > barra.top + 0.5) problemas.push(nombre + ' bajo la barra (' + Math.round(r.bottom) + ' > ' + Math.round(barra.top) + ')');
  };
  debajo('.leaflet-control-attribution', 'la atribución');
  debajo('.mapa-abajo', 'la ficha sin ubicación');
  for (const b of document.querySelectorAll('.mapa-ruta button')) {
    const r = b.getBoundingClientRect();
    const toque = getComputedStyle(b, '::after').width === '44px';
    if (!toque && (r.width < 43.5 || r.height < 43.5)) problemas.push('botón chico ' + Math.round(r.width) + '×' + Math.round(r.height) + ' «' + (b.textContent || b.getAttribute('aria-label')).trim().slice(0, 30) + '»');
  }
  const atribucion = document.querySelector('.leaflet-control-attribution')?.textContent || '';
  if (!atribucion.includes('OpenStreetMap')) problemas.push('sin atribución de OpenStreetMap');
  return problemas;
})()`;

const SOLO = (process.env.PANTALLAS || '').split(',').map((n) => n.trim()).filter(Boolean);
const ELEGIDAS = SOLO.length ? PANTALLAS.filter((p) => SOLO.includes(p.nombre)) : PANTALLAS;

// ── Recorrido ─────────────────────────────────────

/** Más que esto en una pantalla es que se colgó: se avisa y se sigue. */
const MS_TOPE_PANTALLA = 60_000;

class Colgada extends Error {}

function conTope(fn) {
  let reloj;
  const tope = new Promise((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Colgada(`se colgó (más de ${MS_TOPE_PANTALLA / 1000} s)`)), MS_TOPE_PANTALLA);
  });
  return Promise.race([fn(), tope]).finally(() => clearTimeout(reloj));
}

async function main() {
  mkdirSync(SALIDA, { recursive: true });
  const { cdp, proceso, ws } = await abrirChrome();
  let fallos = 0;
  let encabezadoFijo = null;

  try {
    for (const vp of VIEWPORTS) {
      for (const tema of TEMAS) {
        let p = await nuevaPestana(cdp, vp, tema);
        console.log(`\n── ${vp.ancho}×${vp.alto} · ${tema === 'dark' ? 'oscuro' : 'claro'}${SIN_SEGURO ? ' · sin seguro' : ''} ──`);
        for (const pantalla of ELEGIDAS) {
          try {
            await conTope(async () => {
              await pantalla.pasos(p);
              const r = await p.evaluar(MEDIR);
              const desborda = r.scrollHtml > r.cw || r.scrollBody > r.cw;
              const etiqueta = `${pantalla.nombre}`.padEnd(18);
              if (!desborda && r.malos.length === 0) {
                console.log(`  ✓ ${etiqueta} ${r.cw}px`);
              } else {
                fallos++;
                console.log(
                  `  ✗ ${etiqueta} clientWidth ${r.cw} · scrollWidth html ${r.scrollHtml} body ${r.scrollBody} · sin los fijos ${r.sinFijos}`,
                );
                for (const f of r.porFijo) {
                  console.log(`      provoca desborde solo: ${f.elemento} (scroll ${f.scroll}, su contenido mide ${f.anchoPropio}px)`);
                }
                for (const m of r.malos.slice(0, DIAGNOSTICO ? 40 : 8)) {
                  const lado = m.sobraDerecha > 0 ? `+${m.sobraDerecha}px dcha` : `+${m.sobraIzquierda}px izq`;
                  console.log(
                    `      ${lado}${m.fijo ? ' (fijo)' : ''}${m.enScroll ? ' (en scroll)' : ''} ancho ${m.ancho}  ${m.elemento}  «${m.texto}»`,
                  );
                }
              }
              await p.captura(`${pantalla.nombre}-${vp.ancho}-${tema}${SIN_SEGURO ? '-sin-seguro' : ''}`);

              if (pantalla.nombre === 'mapa-grupo') {
                const problemas = await p.evaluar(MEDIR_GRUPO);
                for (const pr of problemas) console.log(`      ✗ grupo: ${pr}`);
                fallos += problemas.length;
              }

              if (['mapa', 'mapa-sin-ubicacion', 'mapa-ruta', 'mapa-futuro'].includes(pantalla.nombre)) {
                const problemas = await p.evaluar(MEDIR_MAPA);
                for (const pr of problemas) console.log(`      ✗ mapa: ${pr}`);
                fallos += problemas.length;
              }

              // El encabezado fijo del registro tiene que seguir arriba al hacer scroll.
              if (pantalla.nombre === 'registro-paso3' && encabezadoFijo === null) {
                encabezadoFijo = await p.evaluar(`(async () => {
                  window.scrollTo(0, 600);
                  await new Promise((r) => setTimeout(r, 300));
                  const e = document.querySelector('.encabezado-fijo');
                  return e ? Math.round(e.getBoundingClientRect().top) : null;
                })()`);
              }
            });
          } catch (e) {
            fallos++;
            if (e instanceof Colgada) {
              console.log(`  ✗ ${pantalla.nombre}: ${e.message}`);
              // La pestaña quedó trabada: otra nueva para las que siguen.
              await Promise.race([p.cerrar(), esperar(5000)]).catch(() => {});
              p = await nuevaPestana(cdp, vp, tema);
            } else {
              console.log(`  ! ${pantalla.nombre}: ${e.message}`);
            }
          }
        }
        await p.cerrar();
      }
    }
  } finally {
    ws.close();
    cerrarChrome(proceso);
  }

  if (encabezadoFijo !== null) console.log(`\nEncabezado fijo del registro tras hacer scroll: top = ${encabezadoFijo}px (0 = sigue arriba)`);
  console.log(`Capturas en ${SALIDA}`);
  if (fallos) {
    console.log(`\n${fallos} pantalla(s) con desborde o error.`);
    process.exit(1);
  }
  console.log('\nSin desborde horizontal en ninguna pantalla.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
