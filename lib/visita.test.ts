import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  celularEsValido,
  telefonoEsValido,
  avisoTelefono,
  componerObservacion,
  separarObservacion,
  TIPOS_INCIDENCIA,
  claveBorrador,
  nuevaIdVisita,
  queHacerTrasEnvio,
  fijarCreadoEn,
  borradorTieneAlgo,
  borradorCaducado,
  guardarBorrador,
  leerBorrador,
  borrarBorrador,
  HORAS_BORRADOR,
  armarPeticionVisita,
  datosTrasVisita,
  fechaHoja,
  prellenadoDesde,
  STATUS_SI_EXISTE,
  leerResultado,
  pasoSiguiente,
  pasoAnterior,
  falloPaso1,
  falloResultado,
  statusDe,
  datosParaEnviar,
  retomarBorrador,
  type Borrador,
  type DatosVisita,
  type FormularioVisita,
} from './visita.ts';
import { nuevaEntrada } from './cola.ts';

// ══════════════════════════════════════════════════
describe('celular o teléfono', () => {
  const AVISO = 'Revisa el número: no parece celular ni fijo';

  // Números reales escritos por los CAP: todos se aceptan sin aviso.
  test('acepta celulares y fijos como los escriben', () => {
    for (const n of [
      '(01) 438-7415',
      '014387415',
      '01 438 7415',
      '01 438 - 7415',
      '963 258 741',
      '963258741',
      '+51 963 258 741',
      '51963258741',
      '044123456', // Trujillo
      '084.123.456', // Cusco
    ]) {
      assert.equal(telefonoEsValido(n), true, n);
      assert.equal(avisoTelefono(n), '', n);
    }
  });

  test('el vacío es válido y no avisa: el teléfono no es obligatorio', () => {
    for (const n of ['', undefined, '   ']) {
      assert.equal(telefonoEsValido(n), true);
      assert.equal(avisoTelefono(n), '');
    }
  });

  // Avisan en ámbar, pero el CAP puede seguir: no hay error que bloquee.
  test('lo que no es celular ni fijo avisa', () => {
    for (const n of ['(01)76655945', '12345']) {
      assert.equal(telefonoEsValido(n), false, n);
      assert.equal(avisoTelefono(n), AVISO, n);
    }
  });

  test('otros casos que avisan', () => {
    for (const n of [
      '98765432', // 8 dígitos
      '9876543210', // 10 dígitos
      '887654321', // no empieza en 9 ni en 0
      '01123456', // 01 con 6 dígitos
      '001234567', // no hay código 00
      '091234567', // ni 09
      '51887654321', // 51 delante de algo que no es celular ni fijo
      'anexo 204',
    ]) {
      assert.equal(celularEsValido(n), false, n);
    }
  });
});

// ══════════════════════════════════════════════════
describe('prefijo de incidencia', () => {
  const TIPO = 'POS no aplica beneficio';

  test('compone el prefijo delante del texto', () => {
    assert.equal(
      componerObservacion(TIPO, 'El POS Niubiz no reconoce el 20%'),
      '[POS no aplica beneficio] El POS Niubiz no reconoce el 20%',
    );
  });

  test('sin tipo deja solo el texto', () => {
    assert.equal(componerObservacion('', 'Todo conforme'), 'Todo conforme');
    assert.equal(componerObservacion(undefined, 'Todo conforme'), 'Todo conforme');
  });

  test('sin texto deja solo el prefijo', () => {
    assert.equal(componerObservacion(TIPO, ''), '[POS no aplica beneficio]');
  });

  test('separa lo que compuso', () => {
    const compuesto = componerObservacion(TIPO, 'La encargada pide visita técnica');
    assert.deepEqual(separarObservacion(compuesto), {
      tipo: TIPO,
      texto: 'La encargada pide visita técnica',
    });
  });

  // El error que esto evita: "[Local cerrado] [POS no aplica beneficio] texto"
  test('cambiar de tipo dos veces no encadena prefijos', () => {
    let obs = componerObservacion('Local cerrado', 'Estaba cerrado al mediodía');

    const { texto } = separarObservacion(obs);
    obs = componerObservacion(TIPO, texto);
    assert.equal(obs, '[POS no aplica beneficio] Estaba cerrado al mediodía');

    const otra = separarObservacion(obs);
    assert.equal(componerObservacion('Otro', otra.texto), '[Otro] Estaba cerrado al mediodía');
  });

  test('quitar el tipo deja el texto limpio', () => {
    const compuesto = componerObservacion(TIPO, 'Pendiente de revisión');
    const { texto } = separarObservacion(compuesto);
    assert.equal(componerObservacion('', texto), 'Pendiente de revisión');
  });

  test('un corchete escrito por el CAP se respeta como texto suyo', () => {
    const escrito = '[urgente] revisar el POS';
    assert.deepEqual(separarObservacion(escrito), { tipo: '', texto: escrito });
  });

  test('sin observación devuelve todo vacío', () => {
    assert.deepEqual(separarObservacion(''), { tipo: '', texto: '' });
    assert.deepEqual(separarObservacion(undefined), { tipo: '', texto: '' });
  });

  test('todos los tipos del brief van y vuelven', () => {
    for (const tipo of TIPOS_INCIDENCIA) {
      const compuesto = componerObservacion(tipo, 'detalle');
      assert.deepEqual(separarObservacion(compuesto), { tipo, texto: 'detalle' });
    }
  });
});

// ══════════════════════════════════════════════════
describe('identificador de la visita', () => {
  test('cada visita nueva lleva el suyo', () => {
    const a = nuevaIdVisita();
    const b = nuevaIdVisita();
    assert.notEqual(a, b);
    assert.ok(a.length > 10);
  });

  // Lo que esto protege: si el id se generara al pulsar Guardar, cada
  // reintento llevaria uno nuevo y el backend no podria reconocerlo.
  test('el borrador conserva el identificador entre reintentos', () => {
    const datos = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => datos.get(k) ?? null,
        setItem: (k: string, v: string) => void datos.set(k, v),
        removeItem: (k: string) => void datos.delete(k),
      },
    };

    const clave = claveBorrador('PC-0123');
    const id = nuevaIdVisita();

    // Primer intento: se guarda el borrador con su id.
    guardarBorrador(clave, {
      idVisita: id,
      paso: 3,
      motivo: 'Visita',
      status: 'Todo Ok',
      tipoIncidencia: '',
      contacto: 'Rosa',
      celular: '',
      procesador: '',
      cod_openpay: '',
      cod_niubiz: '',
      cod_izipay: '',
      beneficios: '',
      material_pop: '',
      observacion: 'Se cortó el envío',
    });

    // El CAP vuelve a entrar: debe recuperar EL MISMO id.
    assert.equal(leerBorrador(clave)?.idVisita, id);
  });

  test('un borrador que solo tiene el identificador está vacío', () => {
    assert.equal(borradorTieneAlgo({ idVisita: nuevaIdVisita() }), false);
  });
});

// ══════════════════════════════════════════════════
describe('qué hacer tras enviar', () => {
  test('guardada', () => {
    assert.equal(queHacerTrasEnvio({ ok: true, data: { fotos: 2 } }), 'guardada');
    assert.equal(queHacerTrasEnvio({ ok: true }), 'guardada');
  });

  // El backend reconoció el id: el primer envío sí llegó. Para el CAP es
  // un éxito como cualquier otro.
  test('repetida cuenta como éxito, no como error', () => {
    assert.equal(
      queHacerTrasEnvio({ ok: true, data: { repetida: true, fotos: 0 } }),
      'repetida',
    );
  });

  test('un corte por el camino se puede reintentar', () => {
    assert.equal(
      queHacerTrasEnvio({ ok: false, reintentable: true }),
      'reintentar',
    );
  });

  // La sesión manda aunque además fuera reintentable: hay que entrar.
  test('la sesión vencida gana sobre todo lo demás', () => {
    assert.equal(
      queHacerTrasEnvio({ ok: false, authError: true, reintentable: true }),
      'sesion',
    );
  });

  test('un rechazo del backend es un error', () => {
    assert.equal(queHacerTrasEnvio({ ok: false }), 'error');
  });
});

describe('borrador', () => {
  /** localStorage mínimo, para poder probar fuera del navegador. */
  function montarStorage() {
    const datos = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => datos.get(k) ?? null,
        setItem: (k: string, v: string) => void datos.set(k, v),
        removeItem: (k: string) => void datos.delete(k),
      },
    };
    return datos;
  }

  const base: Omit<Borrador, 'guardadoEn'> = {
    idVisita: 'v-prueba-1',
    paso: 2,
    motivo: 'Visita',
    status: 'Incidencia',
    tipoIncidencia: 'Local cerrado',
    contacto: 'Rosa Medina',
    celular: '987654321',
    procesador: 'Niubiz',
    cod_openpay: '',
    cod_niubiz: '104552871',
    cod_izipay: '',
    beneficios: '20% dscto',
    material_pop: 'Habladores',
    observacion: 'Estaba cerrado',
  };

  beforeEach(() => {
    montarStorage();
  });

  test('la clave distingue local y asignación', () => {
    assert.equal(claveBorrador('pc-0123'), 'rw_borrador_PC-0123');
    assert.equal(claveBorrador('PC-0123', 'ASG-9'), 'rw_borrador_PC-0123_ASG-9');
    assert.notEqual(claveBorrador('PC-0123'), claveBorrador('CC-0456'));
  });

  // Asics puede estar asignado dos veces hoy: Branding y Cap. Virtual.
  // Cada una debe llevar su propio borrador.
  test('dos asignaciones del mismo local no comparten borrador', () => {
    const branding = claveBorrador('CC-0456', 'ASG-BRAND');
    const virtual = claveBorrador('CC-0456', 'ASG-VIRT');
    assert.notEqual(branding, virtual);

    guardarBorrador(branding, { ...base, observacion: 'Faltan habladores' });
    guardarBorrador(virtual, { ...base, observacion: 'No se conectaron' });

    assert.equal(leerBorrador(branding)?.observacion, 'Faltan habladores');
    assert.equal(leerBorrador(virtual)?.observacion, 'No se conectaron');
  });

  test('el borrador de una asignación no se ve desde la otra', () => {
    const branding = claveBorrador('CC-0456', 'ASG-BRAND');
    const virtual = claveBorrador('CC-0456', 'ASG-VIRT');

    guardarBorrador(branding, base);
    assert.ok(leerBorrador(branding));
    assert.equal(leerBorrador(virtual), null);
  });

  test('la visita extra tampoco comparte con las asignaciones', () => {
    const extra = claveBorrador('CC-0456');
    const conAsg = claveBorrador('CC-0456', 'ASG-BRAND');
    assert.notEqual(extra, conAsg);

    guardarBorrador(conAsg, base);
    assert.equal(leerBorrador(extra), null);
  });

  test('borrar el de una deja intacto el de la otra', () => {
    const branding = claveBorrador('CC-0456', 'ASG-BRAND');
    const virtual = claveBorrador('CC-0456', 'ASG-VIRT');
    guardarBorrador(branding, base);
    guardarBorrador(virtual, base);

    borrarBorrador(branding);
    assert.equal(leerBorrador(branding), null);
    assert.ok(leerBorrador(virtual));
  });

  test('guarda y vuelve a leer lo escrito', () => {
    const clave = claveBorrador('PC-0123');
    guardarBorrador(clave, base);

    const leido = leerBorrador(clave);
    assert.ok(leido);
    assert.equal(leido.contacto, 'Rosa Medina');
    assert.equal(leido.status, 'Incidencia');
    assert.equal(leido.paso, 2);
    assert.ok(leido.guardadoEn > 0);
  });

  test('sin borrador devuelve null', () => {
    assert.equal(leerBorrador(claveBorrador('PC-9999')), null);
  });

  test('caduca a las 24 horas', () => {
    const unDia = HORAS_BORRADOR * 60 * 60 * 1000;
    const viejo = { guardadoEn: Date.now() - unDia - 1000 };
    const reciente = { guardadoEn: Date.now() - 60_000 };

    assert.equal(borradorCaducado(viejo), true);
    assert.equal(borradorCaducado(reciente), false);
    assert.equal(borradorCaducado(null), true);
    assert.equal(borradorCaducado({ guardadoEn: 0 }), true);
  });

  test('un borrador caducado no se ofrece y se limpia solo', () => {
    const clave = claveBorrador('PC-0123');
    guardarBorrador(clave, base);

    const dosDias = Date.now() + 48 * 60 * 60 * 1000;
    assert.equal(leerBorrador(clave, dosDias), null);
    // Ya limpio: tampoco aparece preguntando por el momento actual.
    assert.equal(leerBorrador(clave), null);
  });

  test('borrarBorrador lo quita', () => {
    const clave = claveBorrador('PC-0123');
    guardarBorrador(clave, base);
    assert.ok(leerBorrador(clave));

    borrarBorrador(clave);
    assert.equal(leerBorrador(clave), null);
  });

  test('un borrador vacío no se ofrece', () => {
    const vacio = {
      ...base,
      motivo: null,
      status: null,
      tipoIncidencia: '',
      contacto: '',
      celular: '',
      procesador: '',
      cod_niubiz: '',
      beneficios: '',
      material_pop: '',
      observacion: '',
    };
    assert.equal(borradorTieneAlgo(vacio), false);
    assert.equal(borradorTieneAlgo(base), true);
    assert.equal(borradorTieneAlgo(null), false);
  });

  test('basta un campo con algo para ofrecerlo', () => {
    assert.equal(borradorTieneAlgo({ observacion: 'media frase' }), true);
    assert.equal(borradorTieneAlgo({ observacion: '   ' }), false);
  });

  test('el código de Culqi cuenta', () => {
    assert.equal(borradorTieneAlgo({ cod_culqi: 'CQ-123' }), true);
  });
});

// ══════════════════════════════════════════════════
describe('lo que se envía', () => {
  const local = {
    id_local: 'PC-0001',
    comercio: 'Bodega Rosa',
    mall_puerta: 'Puerta calle',
    direccion: 'Av. Siempre Viva 123',
    kam: 'Ana',
  };
  const datos: DatosVisita = {
    procesador: 'Niubiz, Culqi',
    cod_openpay: '',
    cod_niubiz: '123',
    cod_izipay: '',
    cod_culqi: 'CQ-987',
    beneficios: 'PSI 6, PUNTOS BBVA',
    material_pop: 'Permite',
    motivo: 'Visita',
    contacto: 'Rosa',
    celular: '987654321',
    status: 'Todo Ok',
    observacion: '',
  };
  const envio = { fotosBase64: [], idAsignacion: 'ASG-1', idVisita: 'v-1', creadoEn: 1000 };

  test('cod_culqi viaja en el envío', () => {
    const p = armarPeticionVisita(local, datos, envio);
    assert.equal(p.cod_culqi, 'CQ-987');
    assert.equal(p.procesador, 'Niubiz, Culqi');
    assert.equal(p.id_visita, 'v-1');
    assert.equal(p.creado_en, 1000);
  });

  // La cola guarda la petición tal cual y la reenvía igual.
  test('y en la cola sin conexión', () => {
    const p = armarPeticionVisita(local, datos, envio);
    const entrada = nuevaEntrada('v-1', p, { comercio: 'Bodega Rosa', status: 'Todo Ok', idAsignacion: 'ASG-1', idLocal: 'PC-0001' }, 'cap@x.pe', 1000);
    assert.equal(entrada.payload.cod_culqi, 'CQ-987');
    assert.deepEqual(JSON.parse(JSON.stringify(entrada.payload)), JSON.parse(JSON.stringify(p)));
  });

  test('lo que la visita deja en los datos del local', () => {
    const d = datosTrasVisita(armarPeticionVisita(local, datos, envio), 'Rosa Diaz');
    assert.equal(d.procesador_pos, 'Niubiz, Culqi');
    assert.equal(d.codigo_culqi, 'CQ-987');
    assert.equal(d.material_pop, 'Permite');
    assert.equal(d.contacto_cel, '987654321');
    assert.equal(d.ultimo_status, 'Todo Ok');
    assert.equal(d.ultimo_cap, 'Rosa Diaz');
    assert.equal(datosTrasVisita(armarPeticionVisita(local, datos, envio)).ultimo_cap, undefined);
  });

  test('sin kam, va vacío', () => {
    assert.equal(armarPeticionVisita({ ...local, kam: '' }, datos, envio).kam, '');
  });
});

// ══════════════════════════════════════════════════
describe('hora real de la visita', () => {
  test('la primera vez es el momento de tocar Guardar', () => {
    assert.deepEqual(fijarCreadoEn(null, 'v-1', 1000), { idVisita: 'v-1', creadoEn: 1000 });
  });

  // Un reintento de la misma visita conserva la hora del primer toque.
  test('un reintento de la misma visita no la cambia', () => {
    const primera = fijarCreadoEn(null, 'v-1', 1000);
    assert.equal(fijarCreadoEn(primera, 'v-1', 9000).creadoEn, 1000);
  });

  test('una visita nueva estrena la suya', () => {
    const primera = fijarCreadoEn(null, 'v-1', 1000);
    assert.deepEqual(fijarCreadoEn(primera, 'v-2', 9000), { idVisita: 'v-2', creadoEn: 9000 });
  });
});

// ══════════════════════════════════════════════════
describe('fecha como en la hoja', () => {
  test('dd/MM/yyyy HH:mm en hora de Lima', () => {
    assert.equal(fechaHoja(Date.UTC(2026, 9, 27, 20, 26)), '27/10/2026 15:26');
    // Pasada la medianoche en UTC sigue siendo el día anterior en Lima.
    assert.equal(fechaHoja(Date.UTC(2026, 0, 1, 3, 5)), '31/12/2025 22:05');
  });
});

// ══════════════════════════════════════════════════
describe('prellenado del paso 2', () => {
  test('marca lo de la última visita', () => {
    const p = prellenadoDesde({
      contacto_nombre: 'Rosa',
      contacto_cel: '987654321',
      procesador_pos: 'Niubiz, Culqi',
      codigo_niubiz: '111',
      codigo_culqi: '222',
      beneficios: 'PSI 6, PUNTOS BBVA, 2x1 jueves',
      material_pop: 'Permite',
    });
    assert.equal(p.contacto, 'Rosa');
    assert.equal(p.celular, '987654321');
    assert.deepEqual(p.procesadores.marcados, ['Niubiz', 'Culqi']);
    assert.equal(p.procesadores.codigos.cod_culqi, '222');
    assert.deepEqual(p.beneficios.marcados, ['PSI 6', 'PUNTOS BBVA']);
    assert.equal(p.beneficios.textoOtro, '2x1 jueves');
    assert.deepEqual(p.materialPop, { valor: 'Permite', motivo: '', textoOtro: '' });
  });

  test('"No Permite - <motivo>" de la última visita o de la que se corrige', () => {
    assert.deepEqual(prellenadoDesde({ material_pop: 'No Permite - Por espacio' }).materialPop, {
      valor: 'No permite',
      motivo: 'Por espacio',
      textoOtro: '',
    });
    assert.deepEqual(prellenadoDesde({ material_pop: 'No Permite - Solo en la vitrina' }).materialPop, {
      valor: 'No permite',
      motivo: 'Otro',
      textoOtro: 'Solo en la vitrina',
    });
    assert.deepEqual(prellenadoDesde({ material_pop: 'No Permite' }).materialPop, {
      valor: 'No permite',
      motivo: '',
      textoOtro: '',
    });
  });

  test('sin visitas previas, todo vacío', () => {
    const p = prellenadoDesde({});
    assert.equal(p.contacto, '');
    assert.equal(p.celular, '');
    assert.deepEqual(p.procesadores.marcados, []);
    assert.deepEqual(p.beneficios, { marcados: [], otro: false, textoOtro: '' });
    assert.deepEqual(p.materialPop, { valor: '', motivo: '', textoOtro: '' });
  });
});

// ══════════════════════════════════════════════════
//  ¿El local existe?
// ══════════════════════════════════════════════════
const formulario = (campos: Partial<FormularioVisita> = {}): FormularioVisita => ({
  existe: true,
  procesador: 'Niubiz',
  cod_openpay: '',
  cod_niubiz: '650093078',
  cod_izipay: '',
  cod_culqi: '',
  beneficios: 'PSI 6',
  material_pop: 'No Permite - Por espacio',
  motivo: 'Visita',
  contacto: 'Rosa',
  celular: '987654321',
  status: 'Todo Ok',
  tipoIncidencia: '',
  observacion: 'Todo en orden',
  ...campos,
});

describe('paso 1: ¿el local existe? y el motivo', () => {
  test('las dos son obligatorias', () => {
    assert.equal(falloPaso1({ existe: null, motivo: 'Visita' }), 'Elige si el local existe');
    assert.equal(falloPaso1({ existe: true, motivo: null }), 'Elige qué hiciste en el local');
    // El motivo también con "No".
    assert.equal(falloPaso1({ existe: false, motivo: null }), 'Elige qué hiciste en el local');
    assert.equal(falloPaso1({ existe: true, motivo: 'Visita' }), '');
    assert.equal(falloPaso1({ existe: false, motivo: 'Branding' }), '');
  });
});

describe('flujo "Sí": el resultado se elige en el paso 3', () => {
  test('pasa por los tres pasos', () => {
    assert.equal(pasoSiguiente(1, true), 2);
    assert.equal(pasoSiguiente(2, true), 3);
    assert.equal(pasoSiguiente(3, true), 3);
    assert.equal(pasoAnterior(3, true), 2);
    assert.equal(pasoAnterior(2, true), 1);
    assert.equal(pasoAnterior(1, true), 1);
  });

  test('en el paso 3 no se ofrece "No existe"', () => {
    assert.deepEqual(STATUS_SI_EXISTE, ['Todo Ok', 'Incidencia', 'Reprogramar']);
  });

  test('el resultado es obligatorio antes de guardar', () => {
    assert.equal(falloResultado({ existe: true, status: null, tipoIncidencia: '' }), 'Elige cómo resultó la visita');
    assert.equal(
      falloResultado({ existe: true, status: 'Incidencia', tipoIncidencia: '' }),
      'Elige qué tipo de incidencia fue',
    );
    assert.equal(falloResultado({ existe: true, status: 'Incidencia', tipoIncidencia: 'Local cerrado' }), '');
    assert.equal(falloResultado({ existe: true, status: 'Todo Ok', tipoIncidencia: '' }), '');
    assert.equal(falloResultado({ existe: true, status: 'Reprogramar', tipoIncidencia: '' }), '');
    // "No existe" no se elige en el paso 3: con "Sí" falta el resultado.
    assert.equal(falloResultado({ existe: true, status: 'No existe', tipoIncidencia: '' }), 'Elige cómo resultó la visita');
  });

  test('se envía el resultado elegido con los datos del local', () => {
    const d = datosParaEnviar(formulario());
    assert.equal(d.status, 'Todo Ok');
    assert.equal(d.contacto, 'Rosa');
    assert.equal(d.celular, '987654321');
    assert.equal(d.cod_niubiz, '650093078');
    assert.equal(d.material_pop, 'No Permite - Por espacio');
    assert.equal(d.observacion, 'Todo en orden');
  });

  test('el tipo de incidencia va delante de la observación, solo con Incidencia', () => {
    const inc = datosParaEnviar(formulario({ status: 'Incidencia', tipoIncidencia: 'Local cerrado' }));
    assert.equal(inc.status, 'Incidencia');
    assert.equal(inc.observacion, '[Local cerrado] Todo en orden');
    // Un tipo que quedó de antes no se cuela en otro resultado.
    const ok = datosParaEnviar(formulario({ status: 'Reprogramar', tipoIncidencia: 'Local cerrado' }));
    assert.equal(ok.observacion, 'Todo en orden');
  });
});

describe('flujo "No": se salta el paso 2 y se envía "No existe"', () => {
  test('del paso 1 va al 3, y "Atrás" del 3 vuelve al 1', () => {
    assert.equal(pasoSiguiente(1, false), 3);
    assert.equal(pasoAnterior(3, false), 1);
  });

  test('no pide resultado', () => {
    assert.equal(falloResultado({ existe: false, status: null, tipoIncidencia: '' }), '');
  });

  test('envía "No existe" con los datos del local vacíos', () => {
    const d = datosParaEnviar(formulario({ existe: false, status: 'Incidencia', tipoIncidencia: 'Local cerrado' }));
    assert.equal(d.status, 'No existe');
    for (const campo of [
      'contacto', 'celular', 'procesador', 'cod_openpay', 'cod_niubiz', 'cod_izipay', 'cod_culqi',
      'beneficios', 'material_pop',
    ] as const) {
      assert.equal(d[campo], '', campo);
    }
    // El motivo y la observación sí van; el tipo de incidencia, no.
    assert.equal(d.motivo, 'Visita');
    assert.equal(d.observacion, 'Todo en orden');
  });

  test('al volver a "Sí", los datos del paso 2 siguen ahí', () => {
    // En pantalla no se borran: solo no se envían mientras dice "No".
    const f = formulario({ existe: false });
    const otraVez = datosParaEnviar({ ...f, existe: true });
    assert.equal(otraVez.contacto, 'Rosa');
    assert.equal(otraVez.cod_niubiz, '650093078');
    assert.equal(otraVez.status, 'Todo Ok');
  });

  test('la copia del local conserva sus datos y solo cambia la última visita', () => {
    const local = { id_local: 'PC-0001', comercio: 'Bodega Rosa', mall_puerta: '', direccion: '', kam: '' };
    const envio = { fotosBase64: [], idAsignacion: '', idVisita: 'v-9', creadoEn: Date.UTC(2026, 11, 21, 15) };
    const d = datosTrasVisita(armarPeticionVisita(local, datosParaEnviar(formulario({ existe: false })), envio), 'Ana');
    assert.equal(d.ultimo_status, 'No existe');
    assert.equal(d.ultima_visita, '21/12/2026 10:00');
    assert.equal(d.ultima_observacion, 'Todo en orden');
    for (const campo of [
      'contacto_nombre', 'contacto_cel', 'procesador_pos', 'codigo_openpay', 'codigo_niubiz',
      'codigo_izipay', 'codigo_culqi', 'beneficios', 'material_pop',
    ]) {
      assert.equal(campo in d, false, campo);
    }
  });

  test('el status que se envía y se ve en el resumen', () => {
    assert.equal(statusDe(false, 'Todo Ok'), 'No existe');
    assert.equal(statusDe(true, 'Reprogramar'), 'Reprogramar');
    assert.equal(statusDe(true, 'No existe'), null);
    assert.equal(statusDe(null, null), null);
  });
});

describe('corregir una visita', () => {
  test('"No existe" abre con existe = No y sin resultado', () => {
    assert.deepEqual(leerResultado('No existe'), { existe: false, status: null });
    assert.deepEqual(leerResultado('no existe '), { existe: false, status: null });
  });

  test('otro status abre con Sí y ese resultado marcado', () => {
    assert.deepEqual(leerResultado('Todo Ok'), { existe: true, status: 'Todo Ok' });
    assert.deepEqual(leerResultado('INCIDENCIA'), { existe: true, status: 'Incidencia' });
    assert.deepEqual(leerResultado('Reprogramar'), { existe: true, status: 'Reprogramar' });
  });

  test('sin status, sin responder', () => {
    assert.deepEqual(leerResultado(''), { existe: null, status: null });
    assert.deepEqual(leerResultado('Pendiente'), { existe: null, status: null });
  });
});

describe('borradores', () => {
  test('uno viejo (sin "existe") lo deduce de su status', () => {
    assert.deepEqual(retomarBorrador({ paso: 2, status: 'Incidencia' }), { existe: true, status: 'Incidencia', paso: 2 });
    assert.deepEqual(retomarBorrador({ paso: 1, status: null }), { existe: null, status: null, paso: 1 });
    assert.deepEqual(retomarBorrador({ paso: 3, status: 'No existe' }), { existe: false, status: null, paso: 3 });
  });

  test('uno viejo con "No existe" guardado en el paso 2 sigue en el 3', () => {
    assert.deepEqual(retomarBorrador({ paso: 2, status: 'No existe' }), { existe: false, status: null, paso: 3 });
  });

  test('uno nuevo trae "existe" y conserva el resultado elegido antes', () => {
    assert.deepEqual(retomarBorrador({ paso: 3, existe: false, status: 'Todo Ok' }), {
      existe: false,
      status: 'Todo Ok',
      paso: 3,
    });
    assert.deepEqual(retomarBorrador({ paso: 2, existe: true, status: null }), { existe: true, status: null, paso: 2 });
  });

  test('un paso raro se corrige', () => {
    assert.equal(retomarBorrador({ paso: 0 }).paso, 1);
    assert.equal(retomarBorrador({ paso: 7 }).paso, 3);
    assert.equal(retomarBorrador({}).paso, 1);
  });

  test('haber respondido "¿El local existe?" ya es algo que retomar', () => {
    assert.equal(borradorTieneAlgo({ idVisita: 'v-1', existe: false }), true);
    assert.equal(borradorTieneAlgo({ idVisita: 'v-1', existe: null }), false);
  });
});
