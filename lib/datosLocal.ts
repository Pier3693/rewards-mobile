// ══════════════════════════════════════════════════
//  Paso 2 · Datos del local: procesadores, beneficios
//  y material POP como opciones para marcar.
//
//  En la hoja siguen siendo texto separado por comas
//  ("Niubiz, Culqi"), igual que antes. Aquí se lee ese
//  texto, también los formatos viejos ("6 PSI", "NI"),
//  y se vuelve a escribir. Lo que no se reconoce no se
//  pierde: los procesadores quedan como opción extra y
//  los beneficios van a "Otro".
// ══════════════════════════════════════════════════

/** Minúsculas, sin tildes y sin espacios de más. */
export function normalizar(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Solo letras y números: "Izi Pay." y "izipay" son lo mismo. */
function compacto(texto: string): string {
  return normalizar(texto).replace(/[^a-z0-9]/g, '');
}

function sinRepetir(lista: string[]): string[] {
  return lista.filter((x, i) => lista.indexOf(x) === i);
}

// ── Procesadores ──────────────────────────────────

export type Procesador = 'Openpay' | 'Niubiz' | 'Izipay' | 'Culqi';
export type CampoCodigo = 'cod_openpay' | 'cod_niubiz' | 'cod_izipay' | 'cod_culqi';
export type Codigos = Record<CampoCodigo, string>;

/** Cómo se llama el código en lo que devuelve `getAutocompletado`. */
export type CampoCodigoLocal = 'codigo_openpay' | 'codigo_niubiz' | 'codigo_izipay' | 'codigo_culqi';

export const PROCESADORES: {
  valor: Procesador;
  /** El nombre con que se envía al backend. */
  campo: CampoCodigo;
  /** El nombre con que llega del backend. */
  campoLocal: CampoCodigoLocal;
  etiqueta: string;
  /** Cómo puede venir escrito, ya en compacto(). */
  alias: string[];
}[] = [
  {
    valor: 'Openpay',
    campo: 'cod_openpay',
    campoLocal: 'codigo_openpay',
    etiqueta: 'Código de comercio Openpay',
    alias: ['openpay', 'op'],
  },
  // Visanet es el nombre que tenía Niubiz.
  {
    valor: 'Niubiz',
    campo: 'cod_niubiz',
    campoLocal: 'codigo_niubiz',
    etiqueta: 'Código de comercio Niubiz',
    alias: ['niubiz', 'ni', 'visanet'],
  },
  {
    valor: 'Izipay',
    campo: 'cod_izipay',
    campoLocal: 'codigo_izipay',
    etiqueta: 'Código de comercio Izipay',
    alias: ['izipay', 'iz', 'izi'],
  },
  {
    valor: 'Culqi',
    campo: 'cod_culqi',
    campoLocal: 'codigo_culqi',
    etiqueta: 'Código de comercio Culqi',
    alias: ['culqi'],
  },
];

export const CODIGOS_VACIOS: Codigos = { cod_openpay: '', cod_niubiz: '', cod_izipay: '', cod_culqi: '' };

export interface SeleccionProcesadores {
  /** Los de PROCESADORES por su nombre; los extra, tal como venían. */
  marcados: string[];
  /** Los que venían escritos y no son de la lista: se ofrecen igual. */
  extras: string[];
  codigos: Codigos;
}

export const SIN_PROCESADORES: SeleccionProcesadores = { marcados: [], extras: [], codigos: CODIGOS_VACIOS };

function procesadorDe(texto: string): Procesador | null {
  const c = compacto(texto);
  return PROCESADORES.find((p) => p.alias.includes(c))?.valor || null;
}

/**
 * Lee el texto del procesador ("NI, izipay", "Niubiz/Culqi") y los
 * códigos. Un código con valor marca su procesador aunque el texto no lo
 * nombre.
 */
export function leerProcesadores(texto: string, codigos: Partial<Codigos> = {}): SeleccionProcesadores {
  const cods: Codigos = { ...CODIGOS_VACIOS };
  for (const p of PROCESADORES) cods[p.campo] = String(codigos[p.campo] || '').trim();

  const marcados: string[] = [];
  const extras: string[] = [];
  for (const trozo of String(texto || '').split(/\s*[,;/+\n]\s*|\s+y\s+/i)) {
    const t = trozo.trim();
    if (!t) continue;
    const conocido = procesadorDe(t);
    if (conocido) marcados.push(conocido);
    else if (!extras.some((e) => normalizar(e) === normalizar(t))) {
      extras.push(t);
      marcados.push(t);
    }
  }
  for (const p of PROCESADORES) if (cods[p.campo]) marcados.push(p.valor);

  return { marcados: sinRepetir(marcados), extras, codigos: cods };
}

/** "Niubiz, Culqi": en el orden de la lista y los extra al final. */
export function procesadoresATexto(sel: Pick<SeleccionProcesadores, 'marcados'>): string {
  const conocidos = PROCESADORES.map((p) => p.valor).filter((v) => sel.marcados.includes(v));
  const otros = sel.marcados.filter((m) => !PROCESADORES.some((p) => p.valor === m));
  return [...conocidos, ...otros].join(', ');
}

/**
 * Marca o desmarca. Desmarcar no borra el código: si el CAP lo desmarca
 * sin querer y lo vuelve a marcar, lo escrito sigue ahí. Mientras está
 * desmarcado no se envía (codigosAEnviar).
 */
export function alternarProcesador(sel: SeleccionProcesadores, valor: string): SeleccionProcesadores {
  return sel.marcados.includes(valor)
    ? { ...sel, marcados: sel.marcados.filter((m) => m !== valor) }
    : { ...sel, marcados: [...sel.marcados, valor] };
}

/** Los códigos que se envían y se guardan: solo los de procesadores marcados. */
export function codigosAEnviar(sel: SeleccionProcesadores): Codigos {
  const cods: Codigos = { ...CODIGOS_VACIOS };
  for (const p of PROCESADORES) {
    if (sel.marcados.includes(p.valor)) cods[p.campo] = String(sel.codigos[p.campo] || '').trim();
  }
  return cods;
}

/**
 * "Niubiz 650093078", uno por cada código que tenga el local (los de
 * `getAutocompletado`, es decir, de la última visita), en el orden de la lista.
 */
export function codigosDelLocal(local: Partial<Record<CampoCodigoLocal, unknown>>): string[] {
  return PROCESADORES.flatMap((p) => {
    const codigo = String(local[p.campoLocal] ?? '').trim();
    return codigo ? [`${p.valor} ${codigo}`] : [];
  });
}

export function hayProcesadores(sel: SeleccionProcesadores): boolean {
  return sel.marcados.length > 0;
}

// ── Beneficios ────────────────────────────────────

export const PLAZOS_PSI = [3, 6, 9, 12, 15, 18, 24, 36];

export const BENEFICIOS: string[] = [
  ...PLAZOS_PSI.map((n) => `PSI ${n}`),
  'PUNTOS BBVA',
  'Promo Cuenta Sueldo',
  'Promo regular',
];

export interface SeleccionBeneficios {
  marcados: string[];
  /** "Otro" marcado: se muestra el campo de texto. */
  otro: boolean;
  textoOtro: string;
}

export const SIN_BENEFICIOS: SeleccionBeneficios = { marcados: [], otro: false, textoOtro: '' };

function beneficioDe(texto: string): string | null {
  const c = compacto(texto);
  // "6 PSI", "psi6", "PSI 6": solo los plazos de la lista.
  const psi = c.match(/^psi(\d+)$/) || c.match(/^(\d+)psi$/);
  if (psi) return PLAZOS_PSI.includes(Number(psi[1])) ? `PSI ${Number(psi[1])}` : null;
  return BENEFICIOS.find((b) => compacto(b) === c) || null;
}

/**
 * Lee "6 PSI, Puntos BBVA, 2x1 jueves". Lo que no es de la lista va a
 * Otro, unido con comas, para no perderlo al volver a guardar.
 */
export function leerBeneficios(texto: string): SeleccionBeneficios {
  const marcados: string[] = [];
  const otros: string[] = [];
  // Solo comas y punto y coma: "2x1 jueves y viernes" es un solo texto.
  for (const trozo of String(texto || '').split(/\s*[,;\n]\s*/)) {
    const t = trozo.trim();
    if (!t) continue;
    const conocido = beneficioDe(t);
    if (conocido) marcados.push(conocido);
    else otros.push(t);
  }
  const textoOtro = sinRepetir(otros).join(', ');
  return { marcados: sinRepetir(marcados), otro: !!textoOtro, textoOtro };
}

/** "PSI 6, PUNTOS BBVA, 2x1 jueves": la lista en orden y Otro al final. */
export function beneficiosATexto(sel: SeleccionBeneficios): string {
  const elegidos = BENEFICIOS.filter((b) => sel.marcados.includes(b));
  const otro = sel.otro ? sel.textoOtro.trim() : '';
  return [...elegidos, ...(otro ? [otro] : [])].join(', ');
}

export function alternarBeneficio(sel: SeleccionBeneficios, valor: string): SeleccionBeneficios {
  return sel.marcados.includes(valor)
    ? { ...sel, marcados: sel.marcados.filter((m) => m !== valor) }
    : { ...sel, marcados: [...sel.marcados, valor] };
}

export function hayBeneficios(sel: SeleccionBeneficios): boolean {
  return beneficiosATexto(sel) !== '';
}

// ── Material POP ──────────────────────────────────

//  En la hoja es un solo texto: "Permite", o "No Permite - <motivo>" con
//  el motivo de la lista o lo que el CAP escribió en Otro.

export type MaterialPop = '' | 'Permite' | 'No permite';
export const MATERIAL_POP: Exclude<MaterialPop, ''>[] = ['Permite', 'No permite'];

export type MotivoNoPermite = '' | 'Lineamiento de marca' | 'Por espacio' | 'Otro';
export const MOTIVOS_NO_PERMITE: Exclude<MotivoNoPermite, ''>[] = ['Lineamiento de marca', 'Por espacio', 'Otro'];

export interface SeleccionPop {
  valor: MaterialPop;
  /** Solo cuenta con "No permite". */
  motivo: MotivoNoPermite;
  /** Lo escrito en Otro. Se conserva aunque cambie el motivo. */
  textoOtro: string;
}

export const SIN_POP: SeleccionPop = { valor: '', motivo: '', textoOtro: '' };

/**
 * Lee "Permite", "No Permite - Por espacio", "No Permite - <texto de Otro>"
 * y "No Permite". Un motivo que no es de la lista va a Otro con su texto.
 * Lo que no sea un sí o un no (el viejo "Afiche, stopper…") queda sin elegir.
 */
export function leerMaterialPop(texto: string): SeleccionPop {
  const crudo = String(texto || '').trim();
  const n = normalizar(crudo);
  if (['permite', 'si', 'si permite'].includes(n)) return { ...SIN_POP, valor: 'Permite' };
  if (n === 'no') return { ...SIN_POP, valor: 'No permite' };

  // "No Permite - x", "no permite: x", con guion medio o largo como
  // separador (en escape: el código no lleva esos guiones) o sin separador.
  const m = crudo.match(/^no\s+permite(?![a-z\u00C0-\u024F])\s*[-\u2013\u2014:]?\s*([\s\S]*)$/i);
  if (!m) return SIN_POP;
  const resto = m[1].trim();
  if (!resto) return { ...SIN_POP, valor: 'No permite' };
  const deLista = MOTIVOS_NO_PERMITE.find((x) => x !== 'Otro' && normalizar(x) === normalizar(resto));
  return deLista
    ? { valor: 'No permite', motivo: deLista, textoOtro: '' }
    : { valor: 'No permite', motivo: 'Otro', textoOtro: resto };
}

/** Lo que se guarda en material_pop. "Permite" queda igual que antes. */
export function materialPopATexto(sel: SeleccionPop): string {
  if (sel.valor === 'Permite') return 'Permite';
  if (sel.valor !== 'No permite') return '';
  const motivo = sel.motivo === 'Otro' ? sel.textoOtro.trim() : sel.motivo;
  return motivo ? `No Permite - ${motivo}` : 'No Permite';
}

/** Por qué no se puede seguir, o '' si está bien. */
export function falloMaterialPop(sel: SeleccionPop): string {
  if (sel.valor !== 'No permite') return '';
  if (!sel.motivo) return 'Elige por qué no permite el material POP';
  if (sel.motivo === 'Otro' && !sel.textoOtro.trim()) return 'Escribe el motivo de Otro';
  return '';
}
