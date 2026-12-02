// Run with node -r ts-node/register/transpile-only test/alerta-turbo.postgres.cjs from apps/backend.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { DataSource } = require('typeorm');
const source = require('../src/database/data-source').default;
const { Reporte } = require('../src/reportes/reporte.entity');
const { Usuario } = require('../src/usuarios/usuario.entity');
const { Pago } = require('../src/pagos/pago.entity');
const { ReportesService } = require('../src/reportes/reportes.service');
const { activarTurbo, turboActivo } = require('../src/notificaciones/activacion-turbo');
const { NotificacionesTurboController } = require('../src/notificaciones/notificaciones-turbo.controller');
const { CrearActivacionesTurbo1795710000000 } = require('../src/database/migrations/CrearActivacionesTurbo');
(async () => {
  const url = new URL(source.options.url);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/vecipets_pruebas');
  assert.equal(url.search, '');
  const schema = 'turbo_' + randomUUID().replaceAll('-', '');
  const options = {
    ...source.options, schema,
    extra: { options: '-c search_path=' + schema },
    migrations: [CrearActivacionesTurbo1795710000000],
  };
  const connection = await new DataSource({ ...source.options }).initialize();
  let db;
  let schemaCreated = false;
  try {
    const [destino] = await connection.query("SELECT inet_server_addr()::text AS host, inet_server_port() AS port, current_database() AS db, current_setting('data_directory') AS dir");
    assert.equal(destino.host, '127.0.0.1/32');
    assert.equal(destino.port, Number(url.port));
    assert.equal(destino.db, 'vecipets_pruebas');
    assert.match(destino.dir, /vecipets-turbo-[0-9a-f]{32}$/);
    await connection.query('CREATE SCHEMA ' + schema);
    schemaCreated = true;
    db = await new DataSource(options).initialize();
    await db.synchronize();
    const cuenta = (nombre, extra = {}) => db.manager.save(Usuario, { nombre, correo: nombre + '@example.test', correoVerificado: true, ...extra });
    const propietario = await cuenta('propietario');
    const ciudadana = await cuenta('ciudadana');
    const ciudadano = await cuenta('ciudadano');
    const excluido = await cuenta('excluido', { correoVerificado: false });
    const pendiente = await cuenta('pendiente', { estadoAprobacion: 'PENDIENTE' });
    const reporte = (nombre, publico = false, extra = {}) => db.manager.save(Reporte, {
      usuario: propietario, nombre, tipo: 'PERDIDA', especie: 'Perro', descripcion: 'Prueba local',
      fechaEvento: '2026-11-20', barrioSector: 'Laureles', ciudad: 'Medellin', imagenUrl: '/uploads/prueba.jpg',
      estado: publico ? 'PUBLICO' : 'PENDIENTE', estadoAprobacion: publico ? 'APROBADO' : 'PENDIENTE', ...extra,
    });
    const pago = (r) => db.manager.save(Pago, {
      usuario: propietario, reporte: r, referencia: 'turbo-prueba-' + r.id, montoCentavos: 1500000,
      moneda: 'COP', concepto: 'ALERTA_TURBO', estado: 'APROBADO', wompiTransactionId: 'simulada-' + r.id,
    });
    const antes = new Date(Date.now() - 86400000);
    const futuro = new Date(Date.now() + 86400000);
    const legado = await reporte('Legado', true, { esTurbo: true, turboActivadaEn: antes, turboVenceEn: futuro });
    const legadoPendiente = await reporte('Legado sin vigencia', true);
    await pago(legado); await pago(legadoPendiente);
    const servicio = new ReportesService(db.getRepository(Reporte));
    const normal = await reporte('Normal antes de migrar');
    const aprobado = await servicio.actualizar(normal.id, { estadoAprobacion: 'APROBADO' }, propietario.id, true);
    assert.equal(aprobado.estado, 'PUBLICO');
    assert.equal(aprobado.esTurbo, false);
    assert.equal((await db.runMigrations()).length, 1);
    assert.equal((await db.runMigrations()).length, 0);
    assert.equal((await db.query('SELECT * FROM activaciones_turbo')).length, 0);
    assert.equal((await db.manager.findOneByOrFail(Reporte, { id: legado.id })).turboVenceEn.getTime(), futuro.getTime());
    const moderacion = await reporte('Pago antes de moderar');
    await pago(moderacion);
    const activa = (r, ahora) => db.transaction(m => activarTurbo(m, r.id, ahora));
    await activa(moderacion);
    assert.equal((await db.manager.findOneByOrFail(Reporte, { id: moderacion.id })).turboVenceEn, null);
    await servicio.actualizar(moderacion.id, { estadoAprobacion: 'APROBADO' }, propietario.id, true);
    const activada = await db.manager.findOneByOrFail(Reporte, { id: moderacion.id });
    assert.equal(activada.turboVenceEn - activada.turboActivadaEn, 168 * 3600000);
    const pagoDespues = await reporte('Moderacion antes del pago', true);
    await activa(pagoDespues);
    assert.equal((await db.manager.findOneByOrFail(Reporte, { id: pagoDespues.id })).turboVenceEn, null);
    await pago(pagoDespues);
    await Promise.all([activa(pagoDespues), activa(pagoDespues), activa(pagoDespues)]);
    assert.equal((await db.query('SELECT * FROM activaciones_turbo')).length, 2);
    await reporte('Normal nueva', true);
    const publicos = await servicio.obtenerPublicos({ pagina: 1, limite: 1 });
    assert.equal(publicos.datos[0].id, pagoDespues.id);
    assert.equal((await servicio.obtenerPublicos({ pagina: 2, limite: 1 })).datos[0].id, moderacion.id);
    const detalle = await servicio.obtenerPorId(moderacion.id);
    assert.deepEqual((await servicio.obtenerPorId(moderacion.id, ciudadana.id)).usuario, { id: propietario.id });
    assert.equal((await servicio.obtenerPorId(moderacion.id, propietario.id)).usuario.correo, propietario.correo);
    assert.equal((await servicio.obtenerPorId(moderacion.id, ciudadana.id, true)).usuario.correo, propietario.correo);
    for (const obj of [detalle, publicos.datos[0]]) {
      assert.deepEqual(obj.usuario, { id: propietario.id });
      for (const clave of ['turboActivadaEn', 'turboVenceEn', 'alertaTurbo']) assert.equal(clave in obj, false);
    }
    assert.equal((await servicio.obtenerMisReportes(propietario.id)).find(r => r.id === moderacion.id).alertaTurbo.montoCentavos, 1500000);
    assert.equal((await servicio.obtenerMisReportes(ciudadana.id)).length, 0);
    const bandeja = () => new NotificacionesTurboController(db);
    const req = (u) => ({ sub: u.id });
    const comunidad = await bandeja().listar(req(ciudadana));
    assert.equal(comunidad.noLeidas, 2);
    assert.equal(comunidad.datos[0].contenido.imagenUrl, '/uploads/prueba.jpg');
    assert.deepEqual(Object.keys(comunidad.datos[0].contenido).sort(), ['barrioSector', 'ciudad', 'imagenUrl', 'nombre']);
    assert.ok((await bandeja().listar(req(propietario))).datos.every(n => n.tipo === 'CONFIRMACION'));
    assert.equal((await bandeja().listar(req(excluido))).noLeidas, 0);
    assert.equal((await bandeja().listar(req(pendiente))).noLeidas, 0);
    await assert.rejects(bandeja().leer(req(ciudadano), comunidad.datos[0].id), e => e.getStatus() === 404);
    await bandeja().leer(req(ciudadana), comunidad.datos[0].id);
    assert.equal((await bandeja().listar(req(ciudadano))).noLeidas, 2);
    await db.destroy();
    db = await new DataSource(options).initialize();
    assert.equal((await bandeja().listar(req(ciudadana))).noLeidas, 1);
    await bandeja().leerTodas(req(ciudadana));
    assert.equal((await bandeja().listar(req(ciudadana))).noLeidas, 0);
    assert.equal((await bandeja().listar(req(ciudadano))).noLeidas, 2);
    assert.equal(turboActivo(activada, activada.turboVenceEn), false);
    await db.manager.update(Reporte, moderacion.id, { turboVenceEn: new Date(Date.now() - 1000) });
    await new ReportesService(db.getRepository(Reporte)).actualizar(pagoDespues.id, { estado: 'RESUELTO' }, propietario.id);
    const avisos = (await bandeja().listar(req(ciudadana))).datos;
    assert.equal(avisos.find(n => n.reporteId === moderacion.id).estado, 'FINALIZADA');
    assert.ok(avisos.some(n => n.estado === 'ENCONTRADA'));
    assert.equal((await new ReportesService(db.getRepository(Reporte)).obtenerPorId(moderacion.id)).esTurbo, false);
    console.log('OK: migration, legacy, ordering, privacy, concurrent activation, 168h, inbox permissions and persistence, expiry and resolution');
  } finally {
    if (db?.isInitialized) await db.destroy();
    if (schemaCreated) await connection.query('DROP SCHEMA ' + schema + ' CASCADE');
    await connection.destroy();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });

