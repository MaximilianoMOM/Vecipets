import { randomUUID } from 'node:crypto';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { RolesGuard } from '../guards/roles.guard';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { NotificacionesTurboController } from '../notificaciones/notificaciones-turbo.controller';
import { IntentoPago } from '../pagos/intento-pago.entity';
import { ConceptoPago, EstadoPago, Pago } from '../pagos/pago.entity';
import { PagosService } from '../pagos/pagos.service';
import { Usuario } from '../usuarios/usuario.entity';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';
import { EstadoAprobacionReporte, EstadoReporte, Reporte, TipoReporte } from './reporte.entity';
import { DURACION_TURBO_MS } from './vigencia-publicacion';

describe('Permisos de publicación Turbo desde notificaciones', () => {
  it.each(['detalleTurboNotificado', 'publicarTurboNotificado', 'obtenerHistorialModeracion'] as const)('restringe %s al administrador', metodo => {
    const guard = new RolesGuard(new Reflector());
    const contexto = (rol: string) => ({
      getHandler: () => ReportesController.prototype[metodo],
      getClass: () => ReportesController,
      switchToHttp: () => ({ getRequest: () => ({ usuario: { rol } }) }),
    }) as unknown as ExecutionContext;
    expect(() => guard.canActivate(contexto('CIUDADANO'))).toThrow();
    expect(guard.canActivate(contexto('ADMINISTRADOR'))).toBe(true);
  });
});

const urlPrueba = process.env.VECIPETS_PG_TEST_URL;

describe.skipIf(!urlPrueba)('Publicación Turbo administrativa con PostgreSQL aislado', () => {
  const esquema = `turbo_admin_${randomUUID().replaceAll('-', '')}`;
  const consultarTransaccion = vi.fn();
  const obtenerAvisoPagoTurbo = vi.fn();
  let conexion: DataSource;
  let db: DataSource;
  let reportes: ReportesService;

  beforeAll(async () => {
    const url = new URL(urlPrueba!);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('La prueba requiere PostgreSQL local.');
    conexion = await new DataSource({ type: 'postgres', url: urlPrueba }).initialize();
    await conexion.query(`CREATE SCHEMA ${esquema}`);
    db = await new DataSource({
      type: 'postgres', url: urlPrueba, schema: esquema, extra: { options: `-c search_path=${esquema}` },
      entities: [Usuario, Reporte, Pago, IntentoPago], synchronize: true,
    }).initialize();
    await db.query(`
      CREATE TABLE activaciones_turbo (
        pago_id integer PRIMARY KEY REFERENCES pagos(id), reporte_id integer NOT NULL REFERENCES reportes(id),
        publicada_en timestamptz NOT NULL, contenido jsonb NOT NULL
      );
      CREATE TABLE notificaciones_turbo (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, pago_id integer NOT NULL REFERENCES activaciones_turbo(pago_id),
        usuario_id integer NOT NULL REFERENCES usuarios(id), tipo text NOT NULL, creada_en timestamptz NOT NULL,
        leida_en timestamptz, UNIQUE (pago_id, usuario_id, tipo)
      );
    `);
    const pagos = Object.assign(Object.create(PagosService.prototype) as PagosService, { wompiService: { consultarTransaccion } });
    reportes = new ReportesService(db.getRepository(Reporte), db.getRepository(Usuario), null!, null!, pagos,
      { obtenerAvisoPagoTurbo } as unknown as NotificacionesService);
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (conexion?.isInitialized) {
      await conexion.query(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
      await conexion.destroy();
    }
  });

  async function preparar(publico = false, estadoPago = EstadoPago.APROBADO) {
    const usuario = await db.manager.save(Usuario, { nombre: 'Ciudadano', correo: `${randomUUID()}@example.test`, correoVerificado: true });
    const reporte = await db.manager.save(Reporte, {
      usuario, tipo: TipoReporte.PERDIDA, nombre: 'Luna', especie: 'Perro', descripcion: 'Se perdió en el parque.',
      fechaEvento: '2026-11-20', barrioSector: 'Laureles', imagenUrl: 'https://example.test/luna.png',
      estado: publico ? EstadoReporte.PUBLICO : EstadoReporte.PENDIENTE,
      estadoAprobacion: publico ? EstadoAprobacionReporte.APROBADO : EstadoAprobacionReporte.PENDIENTE,
      publicadoEn: publico ? new Date() : null,
    });
    const pago = await db.manager.save(Pago, {
      usuario, reporte, referencia: randomUUID(), concepto: ConceptoPago.ALERTA_TURBO, estado: estadoPago,
      montoCentavos: 1500000, moneda: 'COP', wompiTransactionId: randomUUID(), moderacionTurbo: publico ? 'PENDIENTE' : null,
    });
    const aviso = { id: `aviso-${pago.id}`, titulo: 'Nuevo pago de Alerta Turbo', reporteId: reporte.id, referencia: pago.referencia, leida: false, creadoEn: new Date() };
    obtenerAvisoPagoTurbo.mockReset().mockReturnValue(aviso);
    const transaccion = { id: pago.wompiTransactionId, reference: pago.referencia, amount_in_cents: pago.montoCentavos, currency: 'COP', status: 'APPROVED' };
    consultarTransaccion.mockReset().mockResolvedValue(transaccion);
    const { versionReporte } = await reportes.detalleTurboNotificado(aviso.id);
    return { usuario, reporte, pago, aviso, transaccion, versionReporte };
  }

  it.each([false, true])('publica usando el pago exacto y conserva fechas con reintentos simultáneos (público: %s)', async publico => {
    const { aviso, pago, reporte, usuario, versionReporte } = await preparar(publico);
    expect((await reportes.detalleTurboNotificado(aviso.id)).puedeConfirmar).toBe(true);
    const resultados = await Promise.all([reportes.publicarTurboNotificado(aviso.id, versionReporte), reportes.publicarTurboNotificado(aviso.id, versionReporte)]);
    expect(resultados).toEqual([{ reporteId: reporte.id, leida: true }, { reporteId: reporte.id, leida: true }]);
    const actual = await db.manager.findOneByOrFail(Reporte, { id: reporte.id });
    expect(actual.estado).toBe('PUBLICO');
    expect(actual.esTurbo).toBe(true);
    expect(actual.turboVenceEn!.getTime() - actual.turboActivadaEn!.getTime()).toBe(DURACION_TURBO_MS);
    if (publico) expect(actual.publicadoEn).toEqual(reporte.publicadoEn);
    expect((await reportes.obtenerParaModeracion()).find(item => item.id === reporte.id)?.solicitudesTurbo).toEqual([]);
    expect(await db.query('SELECT contenido FROM activaciones_turbo WHERE pago_id = $1', [pago.id])).toEqual([
      { contenido: expect.objectContaining({ notificacionAdminLeida: pago.referencia }) },
    ]);
    const avisos = Object.assign(Object.create(NotificacionesService.prototype) as NotificacionesService, {
      dataSource: db, notificaciones: new Map([[pago.referencia, aviso]]),
    });
    expect((await avisos.obtenerNotificacionesAdmin())[0].leida).toBe(true);
    const { datos } = await new NotificacionesTurboController(db).listar({ sub: usuario.id });
    const contenido = datos.find((item: { reporteId: number }) => item.reporteId === reporte.id)?.contenido;
    expect(contenido).toHaveProperty('nombre', 'Luna');
    expect(contenido).not.toHaveProperty('notificacionAdminLeida');
    expect(contenido).not.toHaveProperty('revisionAdminTurbo');
    await reportes.publicarTurboNotificado(aviso.id, versionReporte);
    const reintentado = await db.manager.findOneByOrFail(Reporte, { id: reporte.id });
    expect(reintentado.turboActivadaEn).toEqual(actual.turboActivadaEn);
    expect(reintentado.turboVenceEn).toEqual(actual.turboVenceEn);
  });

  it.each(['PENDING', 'DECLINED', 'EXPIRED', 'REFERENCIA_INCORRECTA', 'MONTO_INCORRECTO', 'MONEDA_INCORRECTA', 'ERROR_WOMPI'])('rechaza la verificación %s sin publicar ni leer', async estado => {
    const { aviso, transaccion, pago, reporte, versionReporte } = await preparar();
    if (estado === 'ERROR_WOMPI') consultarTransaccion.mockRejectedValue(new Error());
    else if (estado === 'REFERENCIA_INCORRECTA') consultarTransaccion.mockResolvedValue({ ...transaccion, reference: 'otra' });
    else if (estado === 'MONTO_INCORRECTO') consultarTransaccion.mockResolvedValue({ ...transaccion, amount_in_cents: 1 });
    else if (estado === 'MONEDA_INCORRECTA') consultarTransaccion.mockResolvedValue({ ...transaccion, currency: 'USD' });
    else consultarTransaccion.mockResolvedValue({ ...transaccion, status: estado });
    await expect(reportes.publicarTurboNotificado(aviso.id, versionReporte)).rejects.toMatchObject({ status: estado === 'ERROR_WOMPI' ? 503 : 409 });
    expect((await db.manager.findOneByOrFail(Reporte, { id: reporte.id })).estado).toBe('PENDIENTE');
    expect(await db.query('SELECT 1 FROM activaciones_turbo WHERE pago_id = $1', [pago.id])).toEqual([]);
  });

  it('no publica un borrador, ni consulta Wompi para pagos pendientes registrados', async () => {
    const { aviso, reporte } = await preparar();
    await db.manager.update(Reporte, reporte.id, { enviadoRevision: false });
    await expect(reportes.publicarTurboNotificado(aviso.id, (await reportes.detalleTurboNotificado(aviso.id)).versionReporte)).rejects.toMatchObject({ status: 409 });
    const pendiente = await preparar(false, EstadoPago.PENDIENTE);
    await expect(reportes.publicarTurboNotificado(pendiente.aviso.id, pendiente.versionReporte)).rejects.toMatchObject({ status: 409 });
    expect(consultarTransaccion).not.toHaveBeenCalled();
  });

  it('conserva una activación vencida y rechaza otra solicitud que no tiene siete días de publicación', async () => {
    const anterior = await preparar();
    await reportes.publicarTurboNotificado(anterior.aviso.id, anterior.versionReporte);
    const vencimiento = new Date(Date.now() - 1000);
    await db.manager.update(Reporte, anterior.reporte.id, { turboVenceEn: vencimiento });
    await expect(reportes.publicarTurboNotificado(anterior.aviso.id, (await reportes.detalleTurboNotificado(anterior.aviso.id)).versionReporte)).rejects.toMatchObject({ status: 409 });
    expect((await db.manager.findOneByOrFail(Reporte, { id: anterior.reporte.id })).turboVenceEn).toEqual(vencimiento);

    const publica = await preparar(true);
    await db.manager.update(Reporte, publica.reporte.id, { publicadoEn: new Date(Date.now() - 88 * 86400000) });
    await expect(reportes.publicarTurboNotificado(publica.aviso.id, (await reportes.detalleTurboNotificado(publica.aviso.id)).versionReporte)).rejects.toMatchObject({ status: 409 });
    expect((await db.manager.findOneByOrFail(Pago, { id: publica.pago.id })).moderacionTurbo).toBe('PENDIENTE');
  });

  it('revierte la publicación si falla la escritura de la constancia de lectura', async () => {
    const { aviso, pago, reporte, versionReporte } = await preparar();
    await db.query(`ALTER TABLE activaciones_turbo ADD CONSTRAINT prueba_fallo_lectura CHECK (NOT (contenido ? 'notificacionAdminLeida')) NOT VALID`);
    try {
      await expect(reportes.publicarTurboNotificado(aviso.id, versionReporte)).rejects.toThrow();
      expect((await db.manager.findOneByOrFail(Reporte, { id: reporte.id })).estado).toBe('PENDIENTE');
      expect(await db.query('SELECT 1 FROM activaciones_turbo WHERE pago_id = $1', [pago.id])).toEqual([]);
    } finally {
      await db.query('ALTER TABLE activaciones_turbo DROP CONSTRAINT prueba_fallo_lectura');
    }
    await expect(reportes.publicarTurboNotificado(aviso.id, versionReporte)).resolves.toMatchObject({ leida: true });
  });

  it.each([{ descripcion: 'Cambió el contenido.' }, { imagenUrl: 'https://example.test/nueva.png' }])('exige volver a revisar si cambia %o', async cambios => {
    const { aviso, pago, reporte, versionReporte } = await preparar();
    await db.manager.update(Reporte, reporte.id, cambios);
    await expect(reportes.publicarTurboNotificado(aviso.id, versionReporte)).rejects.toMatchObject({ status: 409, response: { code: 'REPORTE_MODIFICADO' } });
    expect((await db.manager.findOneByOrFail(Reporte, { id: reporte.id })).estado).toBe('PENDIENTE');
    expect(await db.query('SELECT 1 FROM activaciones_turbo WHERE pago_id = $1', [pago.id])).toEqual([]);
    const nueva = await reportes.detalleTurboNotificado(aviso.id);
    expect(nueva.versionReporte).not.toBe(versionReporte);
    expect(nueva.reporte).toMatchObject(cambios);
    await expect(reportes.publicarTurboNotificado(aviso.id, nueva.versionReporte)).resolves.toMatchObject({ leida: true });
  });

  it('compara la versión después de esperar una edición concurrente', async () => {
    const { aviso, pago, reporte, versionReporte } = await preparar();
    const edicion = db.createQueryRunner();
    await edicion.connect();
    let aprobacion: Promise<unknown> | undefined;
    try {
      await edicion.startTransaction();
      await edicion.manager.update(Reporte, reporte.id, { descripcion: 'Edición concurrente.' });
      aprobacion = reportes.publicarTurboNotificado(aviso.id, versionReporte).catch((error: unknown) => error);
      await vi.waitFor(async () => {
        const [espera] = await db.query(`SELECT count(*)::int AS total FROM pg_stat_activity
          WHERE cardinality(pg_blocking_pids(pid)) > 0 AND query = 'SELECT id FROM reportes WHERE id = $1 FOR UPDATE'`);
        expect(espera.total).toBeGreaterThan(0);
      }, { timeout: 4000 });
      await edicion.commitTransaction();
      expect(await aprobacion).toMatchObject({ status: 409, response: { code: 'REPORTE_MODIFICADO' } });
      expect(await db.query('SELECT 1 FROM activaciones_turbo WHERE pago_id = $1', [pago.id])).toEqual([]);
    } finally {
      if (edicion.isTransactionActive) await edicion.rollbackTransaction();
      await edicion.release();
      await aprobacion;
    }
  });

  it('persiste decisiones y separa la publicación normal de las solicitudes Turbo posteriores', async () => {
    const normal = await preparar();
    await db.manager.update(Pago, normal.pago.id, { concepto: ConceptoPago.LEGADO });
    await reportes.actualizar(normal.reporte.id, { estadoAprobacion: EstadoAprobacionReporte.APROBADO }, normal.usuario.id, true);
    const posterior = await preparar(true);
    await db.manager.update(Pago, posterior.pago.id, { reporte: { id: normal.reporte.id }, usuario: { id: normal.usuario.id } });
    expect((await reportes.obtenerParaModeracion(true)).find(item => item.id === normal.reporte.id)?.solicitudesTurbo)
      .toEqual([expect.objectContaining({ id: posterior.pago.id })]);
    const historial = () => reportes.obtenerHistorialModeracion({ buscar: `#${normal.reporte.id}` });
    expect((await historial()).datos).toEqual([expect.objectContaining({ id: `reporte:${normal.reporte.id}`, tipo: 'NORMAL', estado: 'APROBADO' })]);
    await reportes.moderarTurbo(normal.reporte.id, posterior.pago.id, EstadoAprobacionReporte.RECHAZADO);
    await expect(reportes.moderarTurbo(normal.reporte.id, posterior.pago.id, EstadoAprobacionReporte.APROBADO)).rejects.toMatchObject({ status: 409 });
    expect((await reportes.obtenerParaModeracion(true)).some(item => item.id === normal.reporte.id)).toBe(false);
    expect((await historial()).datos).toEqual([
      expect.objectContaining({ id: `reporte:${normal.reporte.id}`, tipo: 'NORMAL', estado: 'APROBADO' }),
      expect.objectContaining({ id: `turbo:${posterior.pago.id}`, tipo: 'TURBO', estado: 'RECHAZADO', fecha: null, estadoPago: 'APROBADO' }),
    ]);

    const rechazado = await preparar();
    await db.manager.update(Pago, rechazado.pago.id, { concepto: ConceptoPago.LEGADO });
    await reportes.actualizar(rechazado.reporte.id, { estadoAprobacion: EstadoAprobacionReporte.RECHAZADO }, rechazado.usuario.id, true);
    expect((await reportes.obtenerHistorialModeracion({ buscar: String(rechazado.reporte.id), estado: 'RECHAZADO', tipo: 'NORMAL' })).datos)
      .toEqual([expect.objectContaining({ estado: 'RECHAZADO', fecha: null })]);
  });

  it('agrupa una publicación inicial Turbo en una fila y conserva su aprobación después de vencer', async () => {
    const { aviso, pago, reporte, versionReporte } = await preparar();
    await reportes.publicarTurboNotificado(aviso.id, versionReporte);
    await db.manager.update(Reporte, reporte.id, { estado: EstadoReporte.CERRADO, turboVenceEn: new Date(Date.now() - 1000) });
    const resultado = await reportes.obtenerHistorialModeracion({ buscar: String(reporte.id), estado: 'APROBADO', tipo: 'TURBO' });
    expect(resultado.datos).toEqual([expect.objectContaining({ id: `reporte:${reporte.id}`, pagoId: pago.id, estado: 'APROBADO', tipoFecha: 'ACTIVACION' })]);
    const fecha = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota', dateStyle: 'short' }).format(new Date(resultado.datos[0].fecha));
    expect((await reportes.obtenerHistorialModeracion({ buscar: String(reporte.id), fecha })).total).toBe(1);
    expect((await reportes.obtenerHistorialModeracion({ buscar: 'Ciudadano' })).total).toBeGreaterThan(0);
    expect((await reportes.obtenerHistorialModeracion({ buscar: 'luna' })).total).toBeGreaterThan(0);
    expect(await reportes.obtenerHistorialModeracion({ buscar: String(reporte.id), pagina: '2' })).toMatchObject({ datos: [], total: 1, pagina: 2 });
    await expect(reportes.obtenerHistorialModeracion({ fecha: '2026-02-30' })).rejects.toMatchObject({ status: 400 });
  });

  it('mantiene una notificación leída pendiente y conserva por separado el cobro duplicado', async () => {
    const { aviso, pago, reporte, versionReporte } = await preparar();
    const duplicado = { ...aviso, id: 'duplicado', titulo: 'Cobro duplicado para revisión', leida: false };
    const avisos = Object.assign(Object.create(NotificacionesService.prototype) as NotificacionesService, {
      dataSource: db, notificaciones: new Map([[pago.referencia, { ...aviso, leida: true }], ['duplicado', duplicado]]),
    });
    expect(await avisos.obtenerNotificacionesAdmin()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: aviso.id, leida: true, bandeja: 'PENDIENTE_TURBO' }),
      expect.objectContaining({ id: 'duplicado', bandeja: 'OPERATIVA' }),
    ]));
    await reportes.publicarTurboNotificado(aviso.id, versionReporte);
    expect(await avisos.obtenerNotificacionesAdmin()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: aviso.id, leida: true, bandeja: 'GESTIONADA_TURBO' }),
      expect.objectContaining({ id: 'duplicado', bandeja: 'OPERATIVA' }),
    ]));
    expect((await reportes.obtenerParaModeracion(true)).some(item => item.id === reporte.id)).toBe(false);
  });
});
