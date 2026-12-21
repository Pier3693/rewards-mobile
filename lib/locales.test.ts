import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  diasDesde,
  avisoUltimaVisita,
  ultimaFueIncidencia,
  textoAntiguedad,
  etiquetaVisita,
  etiquetasPsiPuntos,
  etiquetasPositivasPsiPuntos,
  esLocalCC,
  textoParaCopiar,
  DIAS_SIN_VISITA_AVISO,
  type LocalCompleto,
} from './locales.ts';

/** Local mínimo; se sobreescribe solo lo que importa en cada caso. */
function local(campos: Partial<LocalCompleto> = {}): LocalCompleto {
  return {
    id_local: 'PC-0001',
    tipo: 'PC',
    comercio: 'Pardos Chicken',
    mall_puerta: 'Puerta Calle',
    direccion: 'Av. Benavides 730',
    distrito: 'Miraflores',
    kam: '',
    psi: '',
    puntos_bbva: '',
    procesador_pos: '',
    codigo_openpay: '',
    codigo_niubiz: '',
    codigo_izipay: '',
    beneficios: '',
    material_pop: '',
    contacto_nombre: '',
    contacto_cel: '',
    ultima_visita: '',
    ultimo_status: '',
    ultima_observacion: '',
    ultimo_cap: '',
    ultimo_motivo: '',
    ...campos,
  };
}

const HOY = new Date(2026, 9, 20, 11, 30); // 20/10/2026

describe('diasDesde', () => {
  test('lee el formato que manda el backend', () => {
    assert.equal(diasDesde('20/10/2026 09:15', HOY), 0);
    assert.equal(diasDesde('19/10/2026 09:15', HOY), 1);
    assert.equal(diasDesde('12/09/2026 16:40', HOY), 38);
  });

  test('funciona sin la hora', () => {
    assert.equal(diasDesde('19/10/2026', HOY), 1);
  });

  test('la hora no mueve el resultado', () => {
    assert.equal(diasDesde('20/10/2026 23:59', HOY), 0);
    assert.equal(diasDesde('20/10/2026 00:01', HOY), 0);
  });

  test('cruza bien el cambio de mes y de año', () => {
    assert.equal(diasDesde('30/09/2026', HOY), 20);
    assert.equal(diasDesde('31/12/2025', new Date(2026, 0, 1)), 1);
  });

  test('sin fecha o con fecha imposible devuelve null', () => {
    assert.equal(diasDesde('', HOY), null);
    assert.equal(diasDesde(undefined, HOY), null);
    assert.equal(diasDesde('nunca', HOY), null);
    assert.equal(diasDesde('31/02/2026', HOY), null);
  });
});

describe('avisoUltimaVisita', () => {
  test('sin visitas avisa "nunca"', () => {
    assert.deepEqual(avisoUltimaVisita(local({ ultima_visita: '' }), HOY), {
      tipo: 'nunca',
    });
  });

  test('el umbral son 30 días exactos', () => {
    // 30 días justos todavía no avisa
    assert.deepEqual(
      avisoUltimaVisita(local({ ultima_visita: '20/09/2026 10:00' }), HOY),
      { tipo: 'reciente', dias: 30 },
    );
    // 31 sí
    assert.deepEqual(
      avisoUltimaVisita(local({ ultima_visita: '19/09/2026 10:00' }), HOY),
      { tipo: 'hace-mucho', dias: 31 },
    );
  });

  test('una visita de ayer es reciente', () => {
    assert.deepEqual(
      avisoUltimaVisita(local({ ultima_visita: '19/10/2026 10:00' }), HOY),
      { tipo: 'reciente', dias: 1 },
    );
  });

  test('el umbral es el que dice la constante', () => {
    assert.equal(DIAS_SIN_VISITA_AVISO, 30);
  });
});

// La ficha decía "PSI · No" y no mostraba los puntos.
describe('etiquetasPsiPuntos', () => {
  const e = (psi: unknown, puntos_bbva: unknown) => etiquetasPsiPuntos({ psi, puntos_bbva });

  test('el plazo de PSI', () => {
    assert.equal(e('6', 'NO').psi, 'PSI 6');
    assert.equal(e('6 PSI', '').psi, 'PSI 6');
    assert.equal(e('PSI 12', '').psi, 'PSI 12');
    assert.equal(e(6, '').psi, 'PSI 6');
  });

  test('sin PSI', () => {
    assert.equal(e('NO', '').psi, 'Sin PSI');
    assert.equal(e('no', '').psi, 'Sin PSI');
    assert.equal(e('', '').psi, 'Sin PSI');
    assert.equal(e(undefined, undefined).psi, 'Sin PSI');
    assert.equal(e('0', '').psi, 'Sin PSI');
  });

  // "Sin PSI" empieza con "s" y se leía como "Con PSI".
  test('lo que empieza con "sin" o "no" es un no', () => {
    assert.equal(e('Sin PSI', '').psi, 'Sin PSI');
    assert.equal(e('SIN PSI', '').psi, 'Sin PSI');
    assert.equal(e('No aplica', '').psi, 'Sin PSI');
    assert.equal(e('Sin PSI 6', '').psi, 'Sin PSI');
    assert.equal(e('', 'sin puntos').puntos, 'Puntos BBVA · No');
    assert.equal(e('', 'Sin Puntos BBVA').puntos, 'Puntos BBVA · No');
    assert.equal(e('', 'No aplica').puntos, 'Puntos BBVA · No');
  });

  test('solo "si", "sí" o "s" son un sí', () => {
    assert.equal(e('Solo efectivo', '').psi, 'Sin PSI');
    assert.equal(e('', 'Sabado').puntos, 'Puntos BBVA · No');
    assert.equal(e('', 'Sí aplica').puntos, 'Puntos BBVA · No');
  });

  test('un sí sin plazo', () => {
    assert.equal(e('SI', '').psi, 'Con PSI');
    assert.equal(e('Sí', '').psi, 'Con PSI');
    assert.equal(e('S', '').psi, 'Con PSI');
    assert.equal(e(' s i ', '').psi, 'Con PSI');
  });

  test('Puntos BBVA', () => {
    assert.equal(e('', 'SI').puntos, 'Puntos BBVA · Sí');
    assert.equal(e('', 'sí').puntos, 'Puntos BBVA · Sí');
    assert.equal(e('', 'S').puntos, 'Puntos BBVA · Sí');
    assert.equal(e('', 'NO').puntos, 'Puntos BBVA · No');
    assert.equal(e('', '').puntos, 'Puntos BBVA · No');
  });
});

// En Hoy solo van las etiquetas que el local sí tiene; los puntos vienen en `pb`.
describe('etiquetasPositivasPsiPuntos', () => {
  const e = (psi: unknown, pb: unknown) => etiquetasPositivasPsiPuntos({ psi, puntos_bbva: pb });

  test('lee el PSI igual que la ficha', () => {
    for (const psi of [6, '6', '6.0', ' 6 ', '6 PSI', 'PSI 6', 'psi6']) {
      assert.deepEqual(e(psi, ''), ['PSI 6'], `psi = ${JSON.stringify(psi)}`);
    }
    assert.deepEqual(e(12, ''), ['PSI 12']);
    assert.deepEqual(e('SI', ''), ['Con PSI']);
    assert.deepEqual(e('Sí', ''), ['Con PSI']);
  });

  test('sin PSI no hay etiqueta', () => {
    for (const psi of ['NO', 'no', '', '  ', '0', 0, undefined, null]) {
      assert.deepEqual(e(psi, ''), [], `psi = ${JSON.stringify(psi)}`);
    }
  });

  test('Puntos BBVA solo si dice sí', () => {
    for (const pb of ['SI', 'si', 'Sí', 'SÍ', ' si ', 'S']) {
      assert.deepEqual(e('', pb), ['Puntos BBVA'], `pb = ${JSON.stringify(pb)}`);
    }
    for (const pb of ['NO', 'no', '', '   ', undefined, null]) {
      assert.deepEqual(e('', pb), [], `pb = ${JSON.stringify(pb)}`);
    }
  });

  test('"Sin PSI", "sin puntos" y "No aplica" no muestran etiqueta', () => {
    assert.deepEqual(e('Sin PSI', 'sin puntos'), []);
    assert.deepEqual(e('No aplica', 'No aplica'), []);
    assert.deepEqual(e('Sin PSI', 'SI'), ['Puntos BBVA']);
  });

  test('"S" es un sí en los dos campos', () => {
    assert.deepEqual(e('S', 'S'), ['Con PSI', 'Puntos BBVA']);
    assert.deepEqual(e('s', ' s '), ['Con PSI', 'Puntos BBVA']);
  });

  test('las dos, PSI primero', () => {
    assert.deepEqual(e('6', 'SI'), ['PSI 6', 'Puntos BBVA']);
  });

  test('coincide con la ficha', () => {
    for (const [psi, pb] of [
      ['6', 'SI'], ['NO', 'NO'], ['SI', ''], ['PSI 12', 'no'],
      ['Sin PSI', 'sin puntos'], ['S', 'S'], ['No aplica', 'Sí'],
    ]) {
      const ficha = etiquetasPsiPuntos({ psi, puntos_bbva: pb });
      const hoy = e(psi, pb);
      assert.equal(hoy.includes(ficha.psi), ficha.psi !== 'Sin PSI');
      assert.equal(hoy.includes('Puntos BBVA'), ficha.puntos === 'Puntos BBVA · Sí');
    }
  });
});

// GMO (PC-0736) visitado hoy no mostraba ninguna etiqueta.
describe('etiquetaVisita', () => {
  const con = (ultima_visita: string, opciones = {}) => etiquetaVisita(local({ ultima_visita }), HOY, opciones);

  test('hoy, en verde', () => {
    assert.deepEqual(con('20/10/2026 15:26'), { texto: 'Visitado hoy', tono: 'ok', reloj: false });
  });

  test('ayer y hace unos días, en gris', () => {
    assert.deepEqual(con('19/10/2026 10:00'), { texto: 'Visitado ayer', tono: 'neutro', reloj: false });
    assert.equal(con('15/10/2026 10:00').texto, 'Visitado hace 5 días');
  });

  test('a los 30 días todavía es reciente; a los 31, el aviso con reloj', () => {
    assert.equal(con('20/09/2026 10:00').texto, 'Visitado hace 30 días');
    assert.deepEqual(con('19/09/2026 10:00'), { texto: 'Sin visita hace 31 días', tono: 'neutro', reloj: true });
  });

  test('sin fecha, o con una imposible, nunca visitado', () => {
    assert.deepEqual(con(''), { texto: 'Nunca visitado', tono: 'neutro', reloj: false });
    assert.equal(con('31/02/2026').texto, 'Nunca visitado');
  });

  test('una visita de hoy que sigue en la cola ya cuenta', () => {
    assert.equal(con('', { encoladaEn: HOY.getTime() }).texto, 'Visitado hoy');
    assert.equal(con('01/10/2026 10:00', { encoladaEn: HOY.getTime() }).tono, 'ok');
  });

  test('la cola no tapa una visita más nueva del backend', () => {
    const ayer = new Date(HOY.getFullYear(), HOY.getMonth(), HOY.getDate() - 1).getTime();
    assert.equal(con('20/10/2026 09:00', { encoladaEn: ayer }).texto, 'Visitado hoy');
    assert.equal(con('', { encoladaEn: ayer }).texto, 'Visitado ayer');
  });
});

describe('ultimaFueIncidencia', () => {
  test('detecta la incidencia sin importar mayúsculas', () => {
    assert.equal(ultimaFueIncidencia(local({ ultimo_status: 'Incidencia' })), true);
    assert.equal(ultimaFueIncidencia(local({ ultimo_status: 'INCIDENCIA' })), true);
  });

  test('los demás resultados no la activan', () => {
    assert.equal(ultimaFueIncidencia(local({ ultimo_status: 'Todo Ok' })), false);
    assert.equal(ultimaFueIncidencia(local({ ultimo_status: 'Reprogramar' })), false);
    assert.equal(ultimaFueIncidencia(local({ ultimo_status: '' })), false);
  });
});

describe('textoAntiguedad', () => {
  test('hoy, ayer y el resto', () => {
    assert.equal(textoAntiguedad(0), 'hoy');
    assert.equal(textoAntiguedad(1), 'ayer');
    assert.equal(textoAntiguedad(37), 'hace 37 días');
    assert.equal(textoAntiguedad(null), '');
  });
});

describe('esLocalCC y textoParaCopiar', () => {
  test('puerta calle: se copia la dirección', () => {
    const pc = local();
    assert.equal(esLocalCC(pc), false);
    assert.equal(textoParaCopiar(pc), 'Av. Benavides 730, Miraflores');
  });

  test('centro comercial: se copia el mall, que es lo único que hay', () => {
    const cc = local({
      tipo: 'CC',
      mall_puerta: 'Jockey Plaza',
      direccion: '',
      distrito: '',
    });
    assert.equal(esLocalCC(cc), true);
    assert.equal(textoParaCopiar(cc), 'Jockey Plaza');
  });

  test('el literal "Puerta Calle" no cuenta como mall', () => {
    assert.equal(esLocalCC(local({ tipo: '', mall_puerta: 'Puerta Calle' })), false);
  });

  test('sin tipo, decide el mall', () => {
    assert.equal(esLocalCC(local({ tipo: '', mall_puerta: 'Real Plaza' })), true);
  });
});
