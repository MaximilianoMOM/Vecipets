import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Jornada } from '../jornadas/jornada.entity';
import { JornadasController } from '../jornadas/jornadas.controller';
import { JornadasService } from '../jornadas/jornadas.service';
import { EstadoReservaJornada, ReservaJornada } from '../jornadas/reserva-jornada.entity';
import { NotificacionesTurboController } from '../notificaciones/notificaciones-turbo.controller';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { IntentoPago } from '../pagos/intento-pago.entity';
import { ConceptoPago, EstadoPago, Pago } from '../pagos/pago.entity';
import { PagosService } from '../pagos/pagos.service';
import { WompiService } from '../pagos/wompi.service';
import { AliadoMapa } from '../reportes/aliado-mapa.entity';
import { AliadosMapaController } from '../reportes/aliados-mapa.controller';
import { AlmacenamientoService } from '../reportes/almacenamiento.service';
import { EstadoAprobacionReporte, EstadoReporte, Reporte, TipoReporte } from '../reportes/reporte.entity';
import { ReportesController } from '../reportes/reportes.controller';
import { ReportesService } from '../reportes/reportes.service';
import { Sede } from '../sedes/sede.entity';
import { SedesController } from '../sedes/sedes.controller';
import { CorreoService } from '../usuarios/correo.service';
import { Usuario } from '../usuarios/usuario.entity';
import { UsuariosController } from '../usuarios/usuarios.controller';
import { UsuariosService } from '../usuarios/usuarios.service';
import { ValidacionImagenesService } from '../validacion-imagenes/validacion-imagenes.service';
import { AgregarCoordenadasSedes1795800000000 } from './migrations/AgregarCoordenadasSedes1795800000000';
import { CrearSedesAliadas1795708900000 } from './migrations/CrearSedesAliadas1795708900000';
import { SepararBorradoresDeModeracion1795708800000 } from './migrations/SepararBorradoresDeModeracion1795708800000';

import { activarTurbo } from '../notificaciones/activacion-turbo';
import { CrearActivacionesTurbo1795710000000 } from './migrations/CrearActivacionesTurbo';

const testUrl = process.env.VECIPETS_PG_TEST_URL;
const entidades = [Usuario, Reporte, Pago, IntentoPago, Jornada, ReservaJornada, Sede, AliadoMapa];
const datosReporte = {
  tipo: TipoReporte.PERDIDA, nombre: 'Mascota de prueba', especie: 'Perro',
  descripcion: 'Se perdió cerca del parque.', fechaEvento: '2026-11-20',
  barrioSector: 'Laureles', imagenUrl: 'https://example.test/mascota.jpg',
};
const datosSede = {
  nombre: 'Sede Laureles', tipo: 'VETERINARIA', direccion: 'Laureles, Medellín',
  horario: 'Lunes a viernes', servicios: ['Vacunación'], telefono: '3000000000',
};

describe.skipIf(!testUrl)('Perfiles y moderación con HTTP y PostgreSQL', () => {
  const esquema = 'perfiles_' + randomUUID().replaceAll('-', '');
  let servidor: INestApplication;
  let db: DataSource;
  let conexion: DataSource;
  let api: ReturnType<typeof request>;
  let jwt: JwtService;
  let ciudadano: Usuario;
  let imagenAprobada = false;
  let borradorId: number;
  let reporteLegadoId: number;

  function adjuntarFoto(solicitud: ReturnType<typeof api.post>, campos: Record<string, string>) {
    const { imagenUrl: _urlHistorica, ...datos } = campos;
    for (const [campo, valor] of Object.entries(datos)) solicitud.field(campo, valor);
    return solicitud.attach('imagen', Buffer.from([0xff, 0xd8, 0xff]), { filename: 'prueba.jpg', contentType: 'image/jpeg' });
  }

  function crearCuenta(rol: string, estadoAprobacion = 'APROBADO') {
    return db.manager.save(Usuario, {
      nombre: 'Cuenta de prueba', correo: randomUUID() + '@example.test',
      correoVerificado: true, rol, estadoAprobacion,
    });
  }

  function cookie(usuario: Usuario, rol = usuario.rol) {
    return 'vecipets_access_token=' + jwt.sign({ sub: usuario.id, rol });
  }

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/vecipets_pruebas') {
      throw new Error('Usa una base local dedicada llamada vecipets_pruebas.');
    }
    conexion = await new DataSource({ type: 'postgres', url: testUrl }).initialize();
    await conexion.query(`CREATE SCHEMA "${esquema}"`);
    db = await new DataSource({ type: 'postgres', url: testUrl, schema: esquema, extra: { options: '-c search_path=' + esquema }, entities: entidades, synchronize: true }).initialize();
    ciudadano = await crearCuenta('CIUDADANO');
    const borrador = await db.manager.save(Reporte, { ...datosReporte, usuario: ciudadano });
    const normal = await db.manager.save(Reporte, { ...datosReporte, usuario: ciudadano });
    borradorId = borrador.id;
    reporteLegadoId = normal.id;
    await db.manager.save(Pago, {
      usuario: ciudadano, reporte: borrador, concepto: ConceptoPago.ALERTA_TURBO,
      referencia: randomUUID(), montoCentavos: 1_500_000,
    });

    const migracion = db.createQueryRunner();
    try {
      await migracion.query(`SET search_path TO "${esquema}"`);
      await migracion.query('DROP TABLE sedes');
      await migracion.query('ALTER TABLE reportes DROP COLUMN enviado_revision');
      await new SepararBorradoresDeModeracion1795708800000().up(migracion);
      await new CrearSedesAliadas1795708900000().up(migracion);
      await new AgregarCoordenadasSedes1795800000000().up(migracion);
      await new CrearActivacionesTurbo1795710000000().up(migracion);
    } finally {
      await migracion.release();
    }

    const modulo = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: randomUUID() })],
      controllers: [UsuariosController, ReportesController, JornadasController, SedesController, NotificacionesTurboController, AliadosMapaController],
      providers: [
        UsuariosService, ReportesService, JornadasService, JwtAuthGuard, RolesGuard,
        { provide: DataSource, useValue: db },
        ...entidades.map((entity) => ({ provide: getRepositoryToken(entity), useValue: db.getRepository(entity) })),
        { provide: CorreoService, useValue: { enviarDecisionSolicitud: vi.fn() } },
        {
          provide: AlmacenamientoService,
          useValue: {
            validarBuffer: () => 'jpg',
            guardarImagen: async () => ({ url: 'https://example.test/mascota.jpg', publicId: 'prueba' }),
          },
        },
        { provide: ValidacionImagenesService, useValue: { validarImagenReporte: async () => ({ aprobada: imagenAprobada }) } },
        { provide: PagosService, useValue: {} },
        { provide: NotificacionesService, useValue: { registrarRevisionReporte: async () => {} } },
        { provide: WompiService, useValue: {} },
        { provide: ConfigService, useValue: new ConfigService() },
      ],
    }).compile();
    jwt = modulo.get(JwtService);
    servidor = modulo.createNestApplication();
    servidor.use(cookieParser());
    servidor.useGlobalPipes(new ValidationPipe({
      whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true },
    }));
    await servidor.listen(0, '127.0.0.1');
    api = request(await servidor.getUrl());
  }, 30_000);

  afterAll(async () => {
    if (servidor) await servidor.close();
    if (db?.isInitialized) await db.destroy();
    if (conexion?.isInitialized) {
      await conexion.query(`DROP SCHEMA IF EXISTS "${esquema}" CASCADE`);
      await conexion.destroy();
    }
  });

  it('protege la bandeja y las fechas de Turbo mediante la sesión real', async () => {
    const [admin, vecina, vecino] = await Promise.all([
      crearCuenta('ADMINISTRADOR'), crearCuenta('CIUDADANO'), crearCuenta('CIUDADANO'),
    ]);
    const reporte = await db.manager.save(Reporte, {
      ...datosReporte, usuario: ciudadano, latitud: 6.25, longitud: -75.57,
    });
    await db.manager.save(Pago, {
      usuario: ciudadano, reporte, referencia: randomUUID(), concepto: ConceptoPago.ALERTA_TURBO,
      estado: EstadoPago.APROBADO, montoCentavos: 1500000, wompiTransactionId: randomUUID(),
    });
    await api.patch('/reportes/' + reporte.id).set('Cookie', cookie(admin))
      .send({ estadoAprobacion: 'APROBADO' }).expect(200);
    const ruta = '/notificaciones/turbo';
    await api.get(ruta).expect(401);
    await api.get(ruta).set('Cookie', cookie(admin)).expect(403);
    const { body: bandeja } = await api.get(ruta).set('Cookie', cookie(vecina)).expect(200);
    const aviso = bandeja.datos.find((item: { reporteId: number }) => item.reporteId === reporte.id);
    expect(aviso).toMatchObject({ tipo: 'COMUNIDAD', estado: 'ACTIVA', leidaEn: null });
    await api.patch(ruta + '/' + aviso.id + '/leida').set('Cookie', cookie(vecino)).expect(404);
    await api.patch(ruta + '/' + aviso.id + '/leida').set('Cookie', cookie(vecina)).expect(200);
    const { body: leida } = await api.get(ruta).set('Cookie', cookie(vecina)).expect(200);
    expect(leida.noLeidas).toBe(bandeja.noLeidas - 1);
    const { body: detalle } = await api.get('/reportes/' + reporte.id).expect(200);
    const { body: mapa } = await api.get('/mapa/reportes').expect(200);
    const datosMapa = mapa.find((item: { id: number }) => item.id === reporte.id);
    for (const publico of [detalle, datosMapa]) {
      expect(publico.esTurbo).toBe(true);
      expect(publico).not.toHaveProperty('turboActivadaEn');
      expect(publico).not.toHaveProperty('turboVenceEn');
      expect(publico).not.toHaveProperty('alertaTurbo');
    }
    await api.get('/reportes/mis-reportes').expect(401);
    const { body: propios } = await api.get('/reportes/mis-reportes').set('Cookie', cookie(ciudadano)).expect(200);
    expect(propios.find((item: { id: number }) => item.id === reporte.id).alertaTurbo)
      .toMatchObject({ estado: 'ACTIVA', estadoPago: 'APROBADO', montoCentavos: 1500000 });
    const { body: ajenos } = await api.get('/reportes/mis-reportes').set('Cookie', cookie(vecina)).expect(200);
    expect(ajenos).toEqual([]);
  });

  it('aplica las migraciones y excluye los borradores Turbo de la moderación', async () => {
    const admin = await crearCuenta('ADMINISTRADOR');
    await api.get('/reportes/moderacion').set('Cookie', cookie(ciudadano, 'ADMINISTRADOR')).expect(403);
    const { body } = await api.get('/reportes/moderacion').set('Cookie', cookie(admin)).expect(200);
    expect(body.map((reporte: Reporte) => reporte.id)).toContain(reporteLegadoId);
    expect(body.map((reporte: Reporte) => reporte.id)).not.toContain(borradorId);
    await api.patch(`/reportes/${borradorId}`).set('Cookie', cookie(admin)).send({ estadoAprobacion: 'APROBADO' }).expect(409);
  });

  it('separa crear, moderar y resolver un reporte según el dueño y el rol', async () => {
    const [admin, vecino, veterinaria] = await Promise.all([
      crearCuenta('ADMINISTRADOR'), crearCuenta('CIUDADANO'), crearCuenta('VETERINARIA'),
    ]);
    await api.post('/reportes').send(datosReporte).expect(401);
    await api.post('/reportes').set('Cookie', cookie(veterinaria)).send(datosReporte).expect(403);
    const ubicacion = { latitud: '6.2459659', longitud: '-75.5934622' };
    const { body: alta } = await adjuntarFoto(api.post('/reportes').set('Cookie', cookie(ciudadano)),
      { ...datosReporte, ciudad: 'Medellín', ...ubicacion }).expect(201);
    const id = alta.reporte.id;
    expect(alta.reporte.estado).toBe('PENDIENTE');
    expect(alta.reporte.usuario).not.toHaveProperty('passwordHash');
    const { body: feed } = await api.get('/reportes').expect(200);
    expect(feed.datos.map((reporte: Reporte) => reporte.id)).not.toContain(id);
    await api.get(`/reportes/${id}`).set('Cookie', cookie(vecino, 'ADMINISTRADOR')).expect(403);
    await api.patch(`/reportes/${id}`).set('Cookie', cookie(ciudadano)).send({ estadoAprobacion: 'APROBADO' }).expect(403);
    await api.patch(`/reportes/${id}`).set('Cookie', cookie(admin)).send({ estadoAprobacion: 'APROBADO' }).expect(200);
    const { body: ficha } = await api.get(`/reportes/${id}`).expect(200);
    expect(ficha).toMatchObject({ ...ubicacion, barrioSector: 'Laureles', ciudad: 'Medellín' });
    const { body: feedAprobado } = await api.get('/reportes?limite=100&pagina=1').expect(200);
    expect(feedAprobado.datos).toContainEqual(expect.objectContaining({ id, ...ubicacion }));
    await api.patch(`/reportes/${id}`).set('Cookie', cookie(admin)).send({ estado: 'RESUELTO' }).expect(403);
    await api.patch(`/reportes/${id}`).set('Cookie', cookie(vecino)).send({ estado: 'RESUELTO' }).expect(403);
    await api.patch(`/reportes/${id}`).set('Cookie', cookie(ciudadano)).send({ estado: 'RESUELTO' }).expect(200);
    const { body: feedResuelto } = await api.get('/reportes').expect(200);
    expect(feedResuelto.datos.map((reporte: Reporte) => reporte.id)).not.toContain(id);
    const { body: propios } = await api.get('/reportes/mis-reportes').set('Cookie', cookie(ciudadano)).expect(200);
    expect(propios).toContainEqual(expect.objectContaining({ id, estado: 'RESUELTO' }));
  });


  it('mantiene el Turbo inicial privado hasta confirmar el pago y revisa por separado un Turbo sobre un reporte p?blico', async () => {
    const admin = await crearCuenta('ADMINISTRADOR');
    const inicial = await db.manager.save(Reporte, { ...datosReporte, usuario: ciudadano });
    const pagoInicial = await db.manager.save(Pago, {
      usuario: ciudadano, reporte: inicial, concepto: ConceptoPago.ALERTA_TURBO,
      referencia: randomUUID(), montoCentavos: 1500000, estado: EstadoPago.PENDIENTE,
    });
    await api.patch('/reportes/' + inicial.id).set('Cookie', cookie(admin))
      .send({ estadoAprobacion: 'APROBADO' }).expect(200);
    await api.get('/reportes/' + inicial.id).expect(403);
    await db.manager.update(Pago, pagoInicial.id, { estado: EstadoPago.APROBADO, wompiTransactionId: randomUUID() });
    await db.transaction(manager => activarTurbo(manager, inicial.id));
    const detalle = await api.get('/reportes/' + inicial.id).expect(200);
    expect(detalle.body).toMatchObject({ esTurbo: true, estado: 'PUBLICO', publicadoEn: expect.any(String) });

    const normal = await db.manager.save(Reporte, {
      ...datosReporte, usuario: ciudadano, estado: EstadoReporte.PUBLICO,
      estadoAprobacion: EstadoAprobacionReporte.APROBADO, publicadoEn: new Date(),
    });
    const pago = await db.manager.save(Pago, {
      usuario: ciudadano, reporte: normal, concepto: ConceptoPago.ALERTA_TURBO, referencia: randomUUID(),
      montoCentavos: 1500000, estado: EstadoPago.APROBADO, wompiTransactionId: randomUUID(), moderacionTurbo: 'PENDIENTE',
    });
    await db.transaction(manager => activarTurbo(manager, normal.id));
    expect((await api.get('/reportes/' + normal.id).expect(200)).body.esTurbo).toBe(false);
    const url = '/reportes/' + normal.id + '/turbo/' + pago.id + '/moderacion';
    await api.patch(url).set('Cookie', cookie(ciudadano)).send({ estadoAprobacion: 'APROBADO' }).expect(403);
    await api.patch(url).set('Cookie', cookie(admin)).send({ estadoAprobacion: 'APROBADO' }).expect(200);
    expect((await api.get('/reportes/' + normal.id).expect(200)).body.esTurbo).toBe(true);
    await api.patch('/reportes/' + normal.id + '/retirar').set('Cookie', cookie(admin)).expect(200);
    await api.get('/reportes/' + normal.id).expect(403);
    expect(await db.manager.findOneBy(Pago, { id: pago.id })).toMatchObject({ estado: EstadoPago.APROBADO });
    const turbo = await api.get('/reportes/turbo-destacadas').expect(200);
    expect(turbo.body.map((r: Reporte) => r.id)).not.toContain(normal.id);
  });

  it('publica autom?ticamente, oculta por vencimiento y autoriza el retiro solo a administraci?n', async () => {
    const admin = await crearCuenta('ADMINISTRADOR');
    const campos = { ...datosReporte, latitud: '6.24596', longitud: '-75.59346' };
    let vigente: number;
    let retirable: number;
    imagenAprobada = true;
    try {
      const alta = await adjuntarFoto(api.post('/reportes').set('Cookie', cookie(ciudadano)), campos).expect(201);
      expect(alta.body.reporte.estado).toBe('PUBLICO');
      expect(alta.body.reporte.publicadoEn).toBeTruthy();
      vigente = alta.body.reporte.id;
      retirable = (await adjuntarFoto(api.post('/reportes').set('Cookie', cookie(ciudadano)), campos).expect(201)).body.reporte.id;
    } finally {
      imagenAprobada = false;
    }
    await api.get('/reportes/' + vigente).expect(200);
    await db.query("UPDATE reportes SET publicado_en = now() - interval '4 months' WHERE id = $1", [vigente]);
    await api.get('/reportes/' + vigente).expect(403);
    const listado = await api.get('/reportes').expect(200);
    expect(listado.body.datos.map((r: Reporte) => r.id)).not.toContain(vigente);

    await api.patch('/reportes/' + retirable + '/retirar').set('Cookie', cookie(ciudadano)).expect(403);
    await api.patch('/reportes/' + retirable + '/retirar').set('Cookie', cookie(admin)).expect(200);
    await api.get('/reportes/' + retirable).expect(403);
    expect(await db.manager.findOneBy(Reporte, { id: retirable })).toMatchObject({ estado: 'CERRADO' });
  });

  it('mantiene fuera del feed un reporte geolocalizado rechazado por moderación', async () => {
    const admin = await crearCuenta('ADMINISTRADOR');
    const { body: alta } = await adjuntarFoto(api.post('/reportes').set('Cookie', cookie(ciudadano)),
      { ...datosReporte, latitud: '6.2459659', longitud: '-75.5934622' }).expect(201);
    const id = alta.reporte.id;
    await api.patch(`/reportes/${id}`).set('Cookie', cookie(admin))
      .send({ estadoAprobacion: 'RECHAZADO' }).expect(200);
    const { body: feed } = await api.get('/reportes').expect(200);
    expect(feed.datos.map((reporte: Reporte) => reporte.id)).not.toContain(id);
    const { body: propios } = await api.get('/reportes/mis-reportes').set('Cookie', cookie(ciudadano)).expect(200);
    expect(propios).toContainEqual(expect.objectContaining({ id, estado: 'RECHAZADO' }));
  });

  it('filtra reportes públicos por ciudad normalizada y combina los demás filtros', async () => {
    const establecidos = [
      { nombre: 'INC02 Luna M1', ciudad: '  MEDELLIN  ' },
      { nombre: 'INC02 Luna M2', ciudad: 'Medelli\u0301n', especie: 'Gato' },
      { nombre: 'INC02 Simón', ciudad: ' ITAGÜÍ ', tipo: TipoReporte.HALLAZGO },
      { nombre: 'INC02 Lía', ciudad: 'La   Estrella' },
    ];
    for (const datos of [
      ...establecidos,
      { nombre: 'INC02 Luna barrio', ciudad: 'Bello', barrioSector: 'Medellín' },
      { nombre: 'INC02 Luna pendiente', ciudad: 'Medellín', estadoAprobacion: EstadoAprobacionReporte.PENDIENTE },
      { nombre: 'INC02 Luna privado', ciudad: 'Medellín', estado: EstadoReporte.RESUELTO },
      { nombre: 'INC02 Luna vencido', ciudad: 'Medellín', publicadoEn: new Date('2000-01-01') },
    ]) {
      await db.manager.save(Reporte, {
        ...datosReporte, usuario: ciudadano, estado: EstadoReporte.PUBLICO,
        estadoAprobacion: EstadoAprobacionReporte.APROBADO, publicadoEn: new Date(), ...datos,
      });
    }
    async function buscar(filtros: Record<string, string> = {}) {
      const { body } = await api.get('/reportes').query({ busqueda: 'INC02', ...filtros }).expect(200);
      return (body.datos as Reporte[]).map(({ nombre }) => nombre).sort();
    }
    expect(await buscar({ ciudad: 'Medellín' })).toEqual(['INC02 Luna M1', 'INC02 Luna M2']);
    expect(await buscar({ ciudad: ' itagui ' })).toEqual(['INC02 Simón']);
    expect(await buscar({ ciudad: 'la estrella' })).toEqual(['INC02 Lía']);
    expect(await buscar({ ciudad: 'Bello' })).toEqual(['INC02 Luna barrio']);
    expect(await buscar({ ciudad: 'Medellín', especie: 'Gato', tipo: 'PERDIDA', busqueda: 'INC02 Luna' })).toEqual(['INC02 Luna M2']);
    expect(await buscar({ ciudad: 'Medellín', especie: 'Gato', tipo: 'HALLAZGO' })).toEqual([]);
    expect(await buscar()).toEqual([...establecidos.map(({ nombre }) => nombre), 'INC02 Luna barrio'].sort());
  });

  it('muestra en el mapa las sedes autorizadas con coordenadas y conserva la ficha de aliados previos', async () => {
    const [vet, refugio, pendiente, sinVerificar] = await Promise.all([
      crearCuenta('VETERINARIA'), crearCuenta('REFUGIO'),
      crearCuenta('VETERINARIA', 'PENDIENTE'), crearCuenta('VETERINARIA'),
    ]);
    await db.manager.update(Usuario, sinVerificar.id, { correoVerificado: false });
    const posicion = { latitud: 6.25, longitud: -75.57 };
    const datosVet = { ...datosSede, nombre: 'Veterinaria Huellitas de prueba' };
    const { body: vetSede } = await api.post('/sedes').set('Cookie', cookie(vet)).send(datosVet).expect(201);
    const vetId = `sede-${vetSede.id}`;
    await api.get(`/mapa/aliados/${vetId}`).expect(404);
    await api.patch(`/sedes/${vetSede.id}`).set('Cookie', cookie(vet))
      .send({ ...datosVet, latitud: posicion.latitud }).expect(400);
    await api.patch(`/sedes/${vetSede.id}`).set('Cookie', cookie(vet))
      .send({ ...datosVet, ...posicion, longitud: -181 }).expect(400);
    await api.patch(`/sedes/${vetSede.id}`).set('Cookie', cookie(vet))
      .send({ ...datosVet, ...posicion }).expect(200);
    const { body: clinica } = await api.post('/sedes').set('Cookie', cookie(vet))
      .send({ ...datosSede, ...posicion, tipo: 'CLINICA', nombre: 'Clínica de prueba' }).expect(201);
    const { body: sedeRefugio } = await api.post('/sedes').set('Cookie', cookie(refugio))
      .send({ ...datosSede, ...posicion, tipo: 'REFUGIO', nombre: 'Refugio de prueba' }).expect(201);
    const noPublicadas = await Promise.all([pendiente, sinVerificar].map((organizador) =>
      db.manager.save(Sede, { ...datosSede, tipo: 'VETERINARIA', ...posicion, organizadorId: organizador.id })));
    const duplicado = await db.manager.save(AliadoMapa, {
      ...posicion, tipo: 'veterinaria', nombre: datosVet.nombre, direccion: datosVet.direccion, municipio: 'Medellín', publicado: true,
    });
    const previo = await db.manager.save(AliadoMapa, {
      ...posicion, tipo: 'refugio', nombre: 'Aliado legado', direccion: datosVet.direccion, municipio: 'Medellín', publicado: true,
    });

    const { body: mapa } = await api.get('/mapa/aliados').expect(200);
    expect(mapa).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: vetId, ...posicion, tipo: 'veterinaria' }),
      expect.objectContaining({ id: `sede-${clinica.id}`, tipo: 'veterinaria' }),
      expect.objectContaining({ id: `sede-${sedeRefugio.id}`, tipo: 'refugio' }),
      expect.objectContaining({ id: previo.id }),
    ]));
    expect(mapa.filter((item: AliadoMapa) => item.nombre === datosVet.nombre)).toHaveLength(1);
    expect(await db.manager.countBy(AliadoMapa, { id: duplicado.id })).toBe(1);
    await api.get(`/mapa/aliados/${previo.id}`).expect(200);
    for (const sede of noPublicadas) {
      expect(mapa.map((item: { id: string | number }) => item.id)).not.toContain(`sede-${sede.id}`);
      await api.get(`/mapa/aliados/sede-${sede.id}`).expect(404);
    }
    const { body: ficha } = await api.get(`/mapa/aliados/${vetId}`).expect(200);
    expect(ficha).toMatchObject({
      nombre: datosVet.nombre, direccion: datosVet.direccion, contacto: datosVet.telefono,
      horarios: datosVet.horario, servicios: datosVet.servicios.join(', '), jornadas: [],
    });
    const { body: conservada } = await api.patch(`/sedes/${vetSede.id}`).set('Cookie', cookie(vet))
      .send({ ...datosVet, horario: 'Sábados' }).expect(200);
    expect(conservada).toMatchObject(posicion);
    await api.patch(`/sedes/${vetSede.id}`).set('Cookie', cookie(vet))
      .send({ ...datosVet, direccion: 'Otra dirección, Medellín' }).expect(200);
    await api.get(`/mapa/aliados/${vetId}`).expect(404);
    await db.manager.update(Usuario, vet.id, { estadoAprobacion: 'RECHAZADO' });
    await api.get(`/mapa/aliados/sede-${clinica.id}`).expect(404);
  });

  it('limita aprobación, sedes y suspensión al rol y titular correctos', async () => {
    const [admin, vet, otraVet, refugio] = await Promise.all([
      crearCuenta('ADMINISTRADOR'), crearCuenta('VETERINARIA', 'PENDIENTE'),
      crearCuenta('VETERINARIA'), crearCuenta('REFUGIO', 'PENDIENTE'),
    ]);
    const sesionVet = cookie(vet);
    await api.post('/sedes').set('Cookie', sesionVet).send(datosSede).expect(403);
    await api.patch(`/usuarios/${vet.id}/aprobacion`).set('Cookie', cookie(ciudadano)).send({ estado: 'APROBADO' }).expect(403);
    await api.patch(`/usuarios/${refugio.id}/aprobacion`).set('Cookie', cookie(admin)).send({ estado: 'RECHAZADO' }).expect(200);
    await api.get('/usuarios/me').set('Cookie', cookie(refugio)).expect(403);
    await api.patch(`/usuarios/${vet.id}/aprobacion`).set('Cookie', cookie(admin)).send({ estado: 'APROBADO' }).expect(200);
    const { body: sede } = await api.post('/sedes').set('Cookie', sesionVet).send(datosSede).expect(201);
    await api.patch(`/sedes/${sede.id}`).set('Cookie', cookie(otraVet)).send(datosSede).expect(404);
    await api.patch(`/sedes/${sede.id}`).set('Cookie', sesionVet).send({ ...datosSede, nombre: 'Sede San Javier' }).expect(200);
    const { body: sedes } = await api.get('/sedes').expect(200);
    expect(sedes).toContainEqual(expect.objectContaining({ id: sede.id, nombre: 'Sede San Javier' }));
    await api.patch(`/usuarios/${vet.id}/suspension`).set('Cookie', cookie(admin)).send({ suspendido: true }).expect(200);
    await api.get('/sedes/mias').set('Cookie', sesionVet).expect(403);
    const { body: directorio } = await api.get('/sedes').expect(200);
    expect(directorio.map((item: Sede) => item.id)).not.toContain(sede.id);
  });

  it('protege la edición y las listas privadas de jornadas y reservas', async () => {
    const [vet, otraVet, vecino] = await Promise.all([
      crearCuenta('VETERINARIA'), crearCuenta('VETERINARIA'), crearCuenta('CIUDADANO'),
    ]);
    const datos = {
      titulo: 'Vacunación', comuna: 'Laureles', direccion: 'Laureles, Medellín',
      inicio: new Date(Date.now() + 86_400_000).toISOString(),
      fin: new Date(Date.now() + 90_000_000).toISOString(), cupos: 10, precioCop: 0,
    };
    const { body: jornada } = await api.post('/jornadas').set('Cookie', cookie(vet)).send(datos).expect(201);
    await api.post('/jornadas/reservar').send({ jornadaId: jornada.id }).expect(401);
    await api.patch(`/jornadas/${jornada.id}`).set('Cookie', cookie(otraVet)).send(datos).expect(404);
    await api.patch(`/jornadas/${jornada.id}`).set('Cookie', cookie(vet)).send({ ...datos, cupos: 12 }).expect(200);
    const reserva = await db.manager.save(ReservaJornada, {
      jornada: { id: jornada.id }, usuario: ciudadano,
      codigo: randomUUID(), nombrePropietario: 'Ciudadano', nombreMascota: 'Mascota',
      estado: EstadoReservaJornada.CONFIRMADA, expiraEn: new Date(Date.now() + 30_000),
    });
    await api.patch(`/jornadas/${jornada.id}`).set('Cookie', cookie(vet)).send(datos).expect(409);
    await api.get(`/jornadas/${jornada.id}/reservas`).set('Cookie', cookie(otraVet)).expect(404);
    await api.get(`/jornadas/${jornada.id}/reservas`).set('Cookie', cookie(ciudadano)).expect(403);
    const { body: reservasJornada } = await api.get(`/jornadas/${jornada.id}/reservas`).set('Cookie', cookie(vet)).expect(200);
    expect(reservasJornada).toContainEqual(expect.objectContaining({ id: reserva.id }));
    const { body: reservasAjenas } = await api.get('/jornadas/mis-reservas').set('Cookie', cookie(vecino)).expect(200);
    expect(reservasAjenas).toEqual([]);
    const { body: reservasPropias } = await api.get('/jornadas/mis-reservas').set('Cookie', cookie(ciudadano)).expect(200);
    expect(reservasPropias).toContainEqual(expect.objectContaining({ id: reserva.id }));
  });
});
