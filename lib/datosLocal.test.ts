import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  leerProcesadores,
  procesadoresATexto,
  alternarProcesador,
  leerBeneficios,
  beneficiosATexto,
  alternarBeneficio,
  leerMaterialPop,
  materialPopATexto,
  falloMaterialPop,
  codigosAEnviar,
  codigosDelLocal,
  PROCESADORES,
  SIN_POP,
  BENEFICIOS,
  SIN_PROCESADORES,
  SIN_BENEFICIOS,
  type MaterialPop,
  type MotivoNoPermite,
  type SeleccionPop,
} from './datosLocal.ts';

// ══════════════════════════════════════════════════
describe('procesadores', () => {
  test('ida y vuelta', () => {
    const sel = leerProcesadores('Niubiz, Culqi');
    assert.deepEqual(sel.marcados, ['Niubiz', 'Culqi']);
    assert.equal(procesadoresATexto(sel), 'Niubiz, Culqi');
    assert.deepEqual(leerProcesadores(procesadoresATexto(sel)).marcados, sel.marcados);
  });

  test('se escriben en el orden de la lista, sin importar el de marcado', () => {
    let sel = alternarProcesador(SIN_PROCESADORES, 'Culqi');
    sel = alternarProcesador(sel, 'Openpay');
    assert.equal(procesadoresATexto(sel), 'Openpay, Culqi');
    assert.equal(procesadoresATexto(SIN_PROCESADORES), '');
  });

  test('formatos viejos, sin importar mayúsculas', () => {
    assert.deepEqual(leerProcesadores('NI').marcados, ['Niubiz']);
    assert.deepEqual(leerProcesadores('niubiz').marcados, ['Niubiz']);
    assert.deepEqual(leerProcesadores('Visanet').marcados, ['Niubiz']);
    assert.deepEqual(leerProcesadores('OP / IZ').marcados, ['Openpay', 'Izipay']);
    assert.deepEqual(leerProcesadores('Izi Pay y culqi').marcados, ['Izipay', 'Culqi']);
    assert.deepEqual(leerProcesadores('Niubiz, NI, niubiz').marcados, ['Niubiz']);
    assert.deepEqual(leerProcesadores('').marcados, []);
  });

  test('un código con valor marca su procesador', () => {
    const sel = leerProcesadores('', { cod_niubiz: '123456' });
    assert.deepEqual(sel.marcados, ['Niubiz']);
    assert.equal(sel.codigos.cod_niubiz, '123456');
    assert.deepEqual(leerProcesadores('Openpay', { cod_culqi: 'CQ-1' }).marcados, ['Openpay', 'Culqi']);
    // Un código vacío o de espacios no marca nada.
    assert.deepEqual(leerProcesadores('', { cod_izipay: '  ' }).marcados, []);
  });

  test('uno que no es de la lista se conserva', () => {
    const sel = leerProcesadores('Niubiz, PagoEfectivo');
    assert.deepEqual(sel.extras, ['PagoEfectivo']);
    assert.deepEqual(sel.marcados, ['Niubiz', 'PagoEfectivo']);
    assert.equal(procesadoresATexto(sel), 'Niubiz, PagoEfectivo');
    assert.equal(procesadoresATexto(alternarProcesador(sel, 'PagoEfectivo')), 'Niubiz');
  });

  // Antes desmarcar borraba el código: un toque sin querer lo perdía.
  test('desmarcar y volver a marcar conserva el código', () => {
    const sel = leerProcesadores('Niubiz, Izipay', { cod_niubiz: '111', cod_izipay: '222' });
    const sin = alternarProcesador(sel, 'Niubiz');
    assert.deepEqual(sin.marcados, ['Izipay']);
    assert.equal(sin.codigos.cod_niubiz, '111');
    assert.equal(sin.codigos.cod_izipay, '222');
    const otraVez = alternarProcesador(sin, 'Niubiz');
    assert.deepEqual(otraVez.marcados, ['Izipay', 'Niubiz']);
    assert.equal(otraVez.codigos.cod_niubiz, '111');
    assert.deepEqual(codigosAEnviar(otraVez), {
      cod_openpay: '',
      cod_niubiz: '111',
      cod_izipay: '222',
      cod_culqi: '',
    });
  });

  test('lo escrito mientras estaba marcado también se conserva', () => {
    let sel = alternarProcesador(SIN_PROCESADORES, 'Culqi');
    sel = { ...sel, codigos: { ...sel.codigos, cod_culqi: 'CQ-9' } };
    sel = alternarProcesador(alternarProcesador(sel, 'Culqi'), 'Culqi');
    assert.equal(sel.codigos.cod_culqi, 'CQ-9');
    assert.equal(codigosAEnviar(sel).cod_culqi, 'CQ-9');
  });

  test('mientras está desmarcado, su código no se envía', () => {
    const sel = leerProcesadores('Niubiz, Izipay', { cod_niubiz: '111', cod_izipay: '222' });
    const sin = alternarProcesador(sel, 'Niubiz');
    assert.deepEqual(codigosAEnviar(sin), {
      cod_openpay: '',
      cod_niubiz: '',
      cod_izipay: '222',
      cod_culqi: '',
    });
    assert.deepEqual(codigosAEnviar(SIN_PROCESADORES), {
      cod_openpay: '',
      cod_niubiz: '',
      cod_izipay: '',
      cod_culqi: '',
    });
    // Sin espacios de más.
    assert.equal(codigosAEnviar({ ...sel, codigos: { ...sel.codigos, cod_niubiz: ' 111 ' } }).cod_niubiz, '111');
  });

  test('los campos que se envían no cambian de nombre', () => {
    assert.deepEqual(
      PROCESADORES.map((p) => [p.valor, p.campo, p.campoLocal, p.etiqueta]),
      [
        ['Openpay', 'cod_openpay', 'codigo_openpay', 'Código de comercio Openpay'],
        ['Niubiz', 'cod_niubiz', 'codigo_niubiz', 'Código de comercio Niubiz'],
        ['Izipay', 'cod_izipay', 'codigo_izipay', 'Código de comercio Izipay'],
        ['Culqi', 'cod_culqi', 'codigo_culqi', 'Código de comercio Culqi'],
      ],
    );
  });
});

// ══════════════════════════════════════════════════
describe('códigos de comercio del local', () => {
  test('uno por cada código con valor, en el orden de la lista', () => {
    assert.deepEqual(
      codigosDelLocal({
        codigo_culqi: 'CQ-1',
        codigo_niubiz: '650093078',
        codigo_izipay: '  ',
        codigo_openpay: '',
      }),
      ['Niubiz 650093078', 'Culqi CQ-1'],
    );
  });

  test('los cuatro', () => {
    assert.deepEqual(
      codigosDelLocal({ codigo_openpay: 'A', codigo_niubiz: 'B', codigo_izipay: 'C', codigo_culqi: 'D' }),
      ['Openpay A', 'Niubiz B', 'Izipay C', 'Culqi D'],
    );
  });

  test('sin códigos, nada', () => {
    assert.deepEqual(codigosDelLocal({}), []);
    // Un backend anterior a Culqi no lo manda; un número de la hoja es número.
    assert.deepEqual(codigosDelLocal({ codigo_niubiz: 650093078 }), ['Niubiz 650093078']);
  });
});

// ══════════════════════════════════════════════════
describe('beneficios', () => {
  test('ida y vuelta, con Otro al final', () => {
    const texto = 'PSI 6, PUNTOS BBVA, 2x1 jueves';
    const sel = leerBeneficios(texto);
    assert.deepEqual(sel.marcados, ['PSI 6', 'PUNTOS BBVA']);
    assert.equal(sel.otro, true);
    assert.equal(sel.textoOtro, '2x1 jueves');
    assert.equal(beneficiosATexto(sel), texto);
    assert.deepEqual(leerBeneficios(beneficiosATexto(sel)), sel);
  });

  test('sin Otro, o con Otro vacío', () => {
    let sel = alternarBeneficio(SIN_BENEFICIOS, 'Promo regular');
    sel = alternarBeneficio(sel, 'PSI 3');
    assert.equal(beneficiosATexto(sel), 'PSI 3, Promo regular');
    assert.equal(beneficiosATexto({ ...sel, otro: true, textoOtro: '   ' }), 'PSI 3, Promo regular');
    // El texto de Otro no se guarda si Otro está desmarcado.
    assert.equal(beneficiosATexto({ ...sel, otro: false, textoOtro: '2x1' }), 'PSI 3, Promo regular');
    assert.equal(beneficiosATexto(SIN_BENEFICIOS), '');
  });

  test('todas las opciones se leen a sí mismas', () => {
    const sel = leerBeneficios(BENEFICIOS.join(', '));
    assert.deepEqual(sel.marcados, BENEFICIOS);
    assert.equal(sel.otro, false);
  });

  test('formatos viejos, sin importar mayúsculas ni tildes', () => {
    assert.deepEqual(leerBeneficios('6 PSI').marcados, ['PSI 6']);
    assert.deepEqual(leerBeneficios('psi12').marcados, ['PSI 12']);
    assert.deepEqual(leerBeneficios('36 psi').marcados, ['PSI 36']);
    assert.deepEqual(leerBeneficios('Puntos BBVA').marcados, ['PUNTOS BBVA']);
    assert.deepEqual(leerBeneficios('promo cuenta sueldo; PROMO REGULAR').marcados, [
      'Promo Cuenta Sueldo',
      'Promo regular',
    ]);
    assert.deepEqual(leerBeneficios('Prómo Régular').marcados, ['Promo regular']);
  });

  test('lo que no es de la lista va a Otro', () => {
    // 7 cuotas no es un plazo de la lista.
    const sel = leerBeneficios('PSI 7, 20% dscto, 2x1 jueves y viernes, 6 PSI');
    assert.deepEqual(sel.marcados, ['PSI 6']);
    assert.equal(sel.textoOtro, 'PSI 7, 20% dscto, 2x1 jueves y viernes');
    assert.equal(beneficiosATexto(sel), 'PSI 6, PSI 7, 20% dscto, 2x1 jueves y viernes');
  });
});

// ══════════════════════════════════════════════════
describe('material POP', () => {
  const pop = (valor: MaterialPop, motivo: MotivoNoPermite = '', textoOtro = ''): SeleccionPop => ({
    valor,
    motivo,
    textoOtro,
  });

  test('las dos opciones', () => {
    assert.deepEqual(leerMaterialPop('Permite'), pop('Permite'));
    assert.deepEqual(leerMaterialPop('  no PERMITE '), pop('No permite'));
    assert.deepEqual(leerMaterialPop('Sí'), pop('Permite'));
    assert.deepEqual(leerMaterialPop('No'), pop('No permite'));
  });

  test('lo demás queda sin elegir', () => {
    assert.deepEqual(leerMaterialPop('Afiche, stopper, habladores'), SIN_POP);
    assert.deepEqual(leerMaterialPop(''), SIN_POP);
    // "No permitenada" no es "No permite".
    assert.deepEqual(leerMaterialPop('No permitenada'), SIN_POP);
  });

  test('lee el motivo de la lista', () => {
    assert.deepEqual(leerMaterialPop('No Permite - Por espacio'), pop('No permite', 'Por espacio'));
    assert.deepEqual(
      leerMaterialPop('No Permite - Lineamiento de marca'),
      pop('No permite', 'Lineamiento de marca'),
    );
    // Sin importar mayúsculas, tildes, espacios ni el separador.
    assert.deepEqual(leerMaterialPop('no permite -  POR ESPACIO '), pop('No permite', 'Por espacio'));
    assert.deepEqual(leerMaterialPop('No permite: lineamiento de márca'), pop('No permite', 'Lineamiento de marca'));
    assert.deepEqual(leerMaterialPop('No permite – Por espacio'), pop('No permite', 'Por espacio'));
    assert.deepEqual(leerMaterialPop('No permite por espacio'), pop('No permite', 'Por espacio'));
  });

  test('un motivo que no es de la lista va a Otro con su texto', () => {
    assert.deepEqual(
      leerMaterialPop('No Permite - El dueño no quiere nada pegado'),
      pop('No permite', 'Otro', 'El dueño no quiere nada pegado'),
    );
    // Un guion dentro del texto se conserva.
    assert.deepEqual(
      leerMaterialPop('No Permite - Remodelación - vuelve en enero'),
      pop('No permite', 'Otro', 'Remodelación - vuelve en enero'),
    );
  });

  test('"No Permite" sin motivo marca solo No permite', () => {
    assert.deepEqual(leerMaterialPop('No Permite'), pop('No permite'));
    assert.deepEqual(leerMaterialPop('No Permite - '), pop('No permite'));
  });

  test('se escribe como en la hoja', () => {
    assert.equal(materialPopATexto(pop('Permite')), 'Permite');
    assert.equal(materialPopATexto(pop('No permite', 'Por espacio')), 'No Permite - Por espacio');
    assert.equal(
      materialPopATexto(pop('No permite', 'Lineamiento de marca')),
      'No Permite - Lineamiento de marca',
    );
    assert.equal(
      materialPopATexto(pop('No permite', 'Otro', '  Está en remodelación ')),
      'No Permite - Está en remodelación',
    );
    assert.equal(materialPopATexto(SIN_POP), '');
  });

  test('"Permite" no arrastra el motivo de antes', () => {
    assert.equal(materialPopATexto(pop('Permite', 'Otro', 'algo')), 'Permite');
    assert.equal(materialPopATexto(pop('No permite', 'Por espacio', 'algo')), 'No Permite - Por espacio');
  });

  test('ida y vuelta', () => {
    for (const texto of [
      'Permite',
      'No Permite - Lineamiento de marca',
      'No Permite - Por espacio',
      'No Permite - Solo deja poner afiches en la vitrina del fondo',
      'No Permite',
      '',
    ]) {
      assert.equal(materialPopATexto(leerMaterialPop(texto)), texto, texto);
    }
  });

  test('el motivo es obligatorio con "No permite"', () => {
    assert.equal(falloMaterialPop(SIN_POP), '');
    assert.equal(falloMaterialPop(pop('Permite')), '');
    assert.equal(falloMaterialPop(pop('No permite')), 'Elige por qué no permite el material POP');
    assert.equal(falloMaterialPop(pop('No permite', 'Por espacio')), '');
    assert.equal(falloMaterialPop(pop('No permite', 'Otro')), 'Escribe el motivo de Otro');
    assert.equal(falloMaterialPop(pop('No permite', 'Otro', '   ')), 'Escribe el motivo de Otro');
    assert.equal(falloMaterialPop(pop('No permite', 'Otro', 'Remodelación')), '');
  });
});
