import { activarTurbo, turboActivo, vigenciaTurboSql } from '../notificaciones/activacion-turbo';
import { createHash } from 'node:crypto';

import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type EntityManager } from 'typeorm';

import {
  Reporte,
  EstadoAprobacionReporte,
  EstadoReporte,
  TipoReporte,
} from './reporte.entity';

import { Usuario } from '../usuarios/usuario.entity';

import { CrearReporteDto } from './dto/crear-reporte.dto';
import { ActualizarReporteDto } from './dto/actualizar-reporte.dto';
import { FiltrarReportesDto } from './dto/filtrar-reportes.dto';

import { AlmacenamientoService } from './almacenamiento.service';
import { PagosService, PRECIO_TURBO_CENTAVOS } from '../pagos/pagos.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { DURACION_TURBO_MS, finPublicacion, publicacionVigenteSql } from './vigencia-publicacion';
import { ConceptoPago, EstadoPago, Pago } from '../pagos/pago.entity';

import {
  ValidacionImagenesService,
  ArchivoImagen,
} from '../validacion-imagenes/validacion-imagenes.service';

@Injectable()
export class ReportesService {
  constructor(
    @InjectRepository(Reporte)
    private readonly reporteRepository: Repository<Reporte>,

    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,

    private readonly almacenamientoService: AlmacenamientoService,

    private readonly validacionImagenesService: ValidacionImagenesService,

    private readonly pagosService: PagosService,
    private readonly notificaciones: NotificacionesService,

  ) {}

  // CREAR REPORTE
  async crear(
    dto: CrearReporteDto,
    usuarioId: number,
    archivo?: ArchivoImagen,
  ) {
    const usuario = await this.usuarioRepository.findOne({
      where: { id: usuarioId },
    });

    if (!usuario) {
      throw new NotFoundException('No se encontró el usuario.');
    }

    if (
      usuario.rol !== 'CIUDADANO' ||
      !usuario.correoVerificado ||
      usuario.estadoAprobacion !== 'APROBADO'
    ) {
      throw new ForbiddenException(
        'Solo los ciudadanos verificados y aprobados pueden crear reportes.',
      );
    }

    if (dto.imagenUrl !== undefined) {
      throw new BadRequestException('Adjunta el archivo de imagen en lugar de enviar una URL.');
    }

    let borrador: Reporte | null = null;
    if (dto.borradorId !== undefined) {
      const id = Number(dto.borradorId);
      if (!Number.isSafeInteger(id) || id <= 0) {
        throw new BadRequestException('El identificador del borrador no es válido.');
      }
      borrador = await this.reporteRepository.findOne({ where: { id, usuario: { id: usuarioId } } });
      if (!borrador) throw new NotFoundException('No se encontró el borrador.');
      if (borrador.enviadoRevision || borrador.estado !== EstadoReporte.PENDIENTE) {
        throw new ConflictException('Este reporte ya no está disponible como borrador.');
      }
    }

    if (!archivo?.buffer?.length && !borrador?.imagenUrl) {
      throw new BadRequestException('Debes adjuntar una fotografía para crear el reporte.');
    }

    let nuevaImagen: Awaited<ReturnType<AlmacenamientoService['guardarImagen']>> | undefined;
    const esTurboDeseado =
      dto.esTurbo === true ||
      dto.esTurbo === 'true' ||
      dto.esTurbo === '1';

    let estadoAprobacion = EstadoAprobacionReporte.PENDIENTE;
    let estado = EstadoReporte.PENDIENTE;

    let mensajeValidacion =
      'El reporte está pendiente de revisión administrativa.';

    if (archivo?.buffer?.length) {
      this.almacenamientoService.validarBuffer(archivo.buffer, archivo.mimetype);

      const decision =
        await this.validacionImagenesService.validarImagenReporte(archivo);

      mensajeValidacion = decision.motivo;

      // Rechazar inmediatamente si la imagen contiene contenido inapropiado
      if (
        decision.motivo &&
        (decision.motivo.toLowerCase().includes('inapropiad') ||
          decision.motivo.toLowerCase().includes('adulto') ||
          decision.motivo.toLowerCase().includes('violencia'))
      ) {
        throw new BadRequestException(
          `Fotografía rechazada por seguridad: ${decision.motivo}`,
        );
      }

      if (!esTurboDeseado && !borrador && decision.aprobada && !decision.esDudosa &&
          !decision.esInapropiada && !decision.errorServicio) {
        estadoAprobacion = EstadoAprobacionReporte.APROBADO;
        estado = EstadoReporte.PUBLICO;
        mensajeValidacion = 'Tu reporte fue publicado autom?ticamente.';
      }
      nuevaImagen = await this.almacenamientoService.guardarImagen(archivo.buffer, archivo.mimetype);
    }

    if (esTurboDeseado) {
      mensajeValidacion = 'Reporte registrado como pendiente de pago de Alerta Turbo ($15.000 COP).';
    }

    const datos = {
      tipo: dto.tipo,
      nombre: dto.nombre.trim(),
      especie: dto.especie,
      raza: dto.raza?.trim() || null,
      color: dto.color?.trim() || null,
      tamano: dto.tamano?.trim() || null,
      sexo: dto.sexo?.trim() || null,
      edad: dto.edad?.trim() || null,
      descripcion: dto.descripcion.trim(),
      fechaEvento: dto.fechaEvento,
      departamento: dto.departamento?.trim() || null,
      ciudad: dto.ciudad?.trim() || null,
      barrioSector: dto.barrioSector.trim(),
      imagenUrl: nuevaImagen?.url ?? borrador!.imagenUrl,
      latitud: dto.latitud ?? null,
      longitud: dto.longitud ?? null,
      direccion: dto.direccion?.trim() || null,
      referencia: dto.referencia?.trim() || null,
      recompensa: dto.recompensa?.trim() ? Number(dto.recompensa) : null,
      estadoAprobacion,
      estado,
      enviadoRevision: !esTurboDeseado,
      publicadoEn: estado === EstadoReporte.PUBLICO ? new Date() : null,
    };

    let guardado: Reporte;
    try {
      if (borrador) {
        const actualizado = await this.reporteRepository.update({
          id: borrador.id,
          estado: EstadoReporte.PENDIENTE,
          enviadoRevision: false,
          imagenUrl: borrador.imagenUrl,
        }, datos);
        if (!actualizado.affected) throw new ConflictException('El borrador cambió. Recarga la página.');
        guardado = Object.assign(borrador, datos);
      } else {
        const reporte = this.reporteRepository.create({ ...datos, usuario, esTurbo: false });
        guardado = await this.reporteRepository.save(reporte);
      }
    } catch (error) {
      if (nuevaImagen) {
        const referenciada = await this.reporteRepository.existsBy({ imagenUrl: nuevaImagen.url }).catch(() => true);
        if (!referenciada) await this.almacenamientoService.eliminarNuevaImagen(nuevaImagen.publicId);
      }
      throw error;
    }

    // Si el usuario seleccionó Alerta Turbo, generar la transacción asociada con Wompi
    if (esTurboDeseado) {
      const resultadoPago = await this.pagosService.crearPagoAlertaTurbo(
        usuarioId,
        guardado.id,
      );

      return {
        mensaje:
          'Borrador guardado correctamente. Procede a Wompi para realizar el pago de Alerta Turbo.',
        validacion: {
          estadoAprobacion,
          estadoReporte: estado,
          detalles: mensajeValidacion,
        },
        reporte: this.serializarReporte({ ...guardado, usuario }),
        borradorId: guardado.id,
        pago: resultadoPago.pago,
        checkout: (resultadoPago as any).checkout,
        checkoutUrl: resultadoPago.checkoutUrl,
        esTurbo: true,
      };
    }

    if (estado === EstadoReporte.PENDIENTE) {
      await this.notificaciones.registrarRevisionReporte(guardado.id, usuario.nombre);
    }

    return {
      mensaje: estado === EstadoReporte.PUBLICO
        ? mensajeValidacion
        : 'Tu reporte fue recibido y est? pendiente de revisi?n.',
      validacion: {
        estadoAprobacion,
        estadoReporte: estado,
        detalles: mensajeValidacion,
      },
      reporte: this.serializarReporte({ ...guardado, usuario }),
      borradorId: guardado.id,
    };
  }

  // ==========================================
  // CONSULTAR BORRADOR CON ESTADO DE PAGO
  // ==========================================
  async obtenerBorrador(id: number, usuarioId: number) {
    const reporte = await this.reporteRepository.findOne({
      where: { id, usuario: { id: usuarioId } },
      relations: { usuario: true },
    });

    if (!reporte) {
      throw new NotFoundException('No se encontró el borrador o no te pertenece.');
    }

    const pago = await this.pagosService.consultarPagoPorReporte(usuarioId, id);
    const pagoAprobado = pago?.estado === EstadoPago.APROBADO;

    return {
      reporte: this.serializarReporte(reporte),
      pago,
      pagoAprobado,
      mensaje: pagoAprobado
        ? 'Pago aprobado. La vigencia de Alerta Turbo requiere que el reporte esté aprobado y público.'
        : 'Borrador cargado correctamente.',
    };
  }

  // ==========================================
  // CONFIRMAR Y PUBLICAR REPORTE BORRADOR
  // ==========================================
  async publicarBorrador(
    id: number,
    usuarioId: number,
    dto?: ActualizarReporteDto,
  ) {
    const reporte = await this.reporteRepository.findOne({
      where: { id, usuario: { id: usuarioId } },
      relations: { usuario: true },
    });

    if (!reporte) {
      throw new NotFoundException('No se encontró el reporte o no te pertenece.');
    }
    const esBorrador = reporte.estado === EstadoReporte.PENDIENTE && !reporte.enviadoRevision;
    if (!esBorrador && reporte.estado !== EstadoReporte.RECHAZADO) {
      throw new ConflictException('Este reporte ya no está disponible para enviar a revisión.');
    }

    // Aplicar modificaciones finales si el usuario editó algún campo antes de enviar
    if (dto) {
      if (dto.nombre !== undefined) reporte.nombre = dto.nombre.trim();
      if (dto.especie !== undefined) reporte.especie = dto.especie;
      if (dto.raza !== undefined) reporte.raza = dto.raza?.trim() || null;
      if (dto.color !== undefined) reporte.color = dto.color?.trim() || null;
      if (dto.tamano !== undefined) reporte.tamano = dto.tamano?.trim() || null;
      if (dto.sexo !== undefined) reporte.sexo = dto.sexo?.trim() || null;
      if (dto.edad !== undefined) reporte.edad = dto.edad?.trim() || null;
      if (dto.descripcion !== undefined) reporte.descripcion = dto.descripcion.trim();
      if (dto.fechaEvento !== undefined) reporte.fechaEvento = dto.fechaEvento;
      if (dto.barrioSector !== undefined) reporte.barrioSector = dto.barrioSector.trim();
      if (dto.departamento !== undefined) reporte.departamento = dto.departamento?.trim() || null;
      if (dto.ciudad !== undefined) reporte.ciudad = dto.ciudad?.trim() || null;
      if (dto.latitud !== undefined) reporte.latitud = dto.latitud;
      if (dto.longitud !== undefined) reporte.longitud = dto.longitud;
      if (dto.direccion !== undefined) reporte.direccion = dto.direccion?.trim() || null;
      if (dto.latitud !== undefined) reporte.latitud = dto.latitud;
      if (dto.longitud !== undefined) reporte.longitud = dto.longitud;
      if (dto.referencia !== undefined) reporte.referencia = dto.referencia?.trim() || null;
      if (dto.recompensa !== undefined) {
        reporte.recompensa =
          dto.recompensa !== null && dto.recompensa !== ''
            ? Number(dto.recompensa)
            : null;
      }
    }

    // Verificar si existe pago aprobado de Alerta Turbo para este reporte
    const pagoTurbo = await this.pagosService.consultarPagoPorReporte(usuarioId, id);
    const pagoAprobado = pagoTurbo?.estado === EstadoPago.APROBADO;

    // El reporte queda formalmente enviado y en estado PENDIENTE de aprobación por el administrador
    reporte.estado = EstadoReporte.PENDIENTE;
    reporte.estadoAprobacion = EstadoAprobacionReporte.PENDIENTE;
    reporte.enviadoRevision = true;

    const guardado = await this.reporteRepository.save(reporte);

    return {
      mensaje: pagoAprobado
        ? 'Pago confirmado. Alerta Turbo se activará cuando se apruebe el reporte.'
        : 'Reporte enviado con éxito. Queda pendiente de aprobación por el administrador.',
      reporte: this.serializarReporte(guardado),
      esTurbo: reporte.esTurbo,
      estadoAprobacion: reporte.estadoAprobacion,
      estado: reporte.estado,
    };
  }

  // OBTENER REPORTES PÚBLICOS
  async obtenerParaModeracion(soloPendientes = false) {
    const solicitudes: { id: number; reporteId: number; estadoPago: EstadoPago }[] =
      await this.reporteRepository.query(`
        SELECT pago.id, pago.reporte_id AS "reporteId", pago.estado AS "estadoPago"
        FROM pagos pago JOIN reportes reporte ON reporte.id = pago.reporte_id
        WHERE pago.concepto = 'ALERTA_TURBO' AND pago.moderacion_turbo = 'PENDIENTE'
          AND pago.estado IN ('PENDIENTE', 'APROBADO') AND reporte.estado = 'PUBLICO'
          AND ${publicacionVigenteSql('reporte.publicado_en')}
        ORDER BY pago.id DESC`);
    const porReporte = new Map<number, typeof solicitudes>();
    for (const solicitud of solicitudes) {
      const anteriores = porReporte.get(solicitud.reporteId) ?? [];
      anteriores.push(solicitud);
      porReporte.set(solicitud.reporteId, anteriores);
    }
    const reportes = await this.reporteRepository.find({
      where: soloPendientes ? [
        { enviadoRevision: true, estado: EstadoReporte.PENDIENTE, estadoAprobacion: EstadoAprobacionReporte.PENDIENTE },
        ...(porReporte.size ? [{ enviadoRevision: true, estado: EstadoReporte.PUBLICO, id: In([...porReporte.keys()]) }] : []),
      ] : { enviadoRevision: true },
      relations: { usuario: true },
      order: { creadoEn: 'DESC' },
    });
    return reportes.map(reporte => ({
      ...this.serializarReporte(reporte), solicitudesTurbo: porReporte.get(reporte.id) ?? [],
    }));
  }

  async obtenerHistorialModeracion(filtros: Record<string, unknown>) {
    const { estado, tipo, fecha, buscar, pagina } = filtros;
    if (estado !== undefined && estado !== 'APROBADO' && estado !== 'RECHAZADO') {
      throw new BadRequestException('El estado del historial no es válido.');
    }
    if (tipo !== undefined && tipo !== 'NORMAL' && tipo !== 'TURBO') {
      throw new BadRequestException('El tipo de reporte no es válido.');
    }
    if (fecha !== undefined && (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.startsWith('0000') ||
      !Number.isFinite(Date.parse(fecha)) || new Date(fecha).toISOString().slice(0, 10) !== fecha)) {
      throw new BadRequestException('La fecha del historial no es válida.');
    }
    if (buscar !== undefined && (typeof buscar !== 'string' || buscar.length > 150)) {
      throw new BadRequestException('La búsqueda del historial no es válida.');
    }
    if (pagina !== undefined && (typeof pagina !== 'string' || !/^[1-9]\d{0,6}$/.test(pagina))) {
      throw new BadRequestException('La página del historial no es válida.');
    }
    const numeroPagina = Number(pagina ?? 1);
    const limite = 12;
    const [resultado] = await this.reporteRepository.query(`
      WITH decisiones AS (
        SELECT 'reporte:' || r.id AS id, r.id AS "reporteId", r.nombre, r.imagen_url AS "imagenUrl", u.nombre AS usuario,
          CASE WHEN inicial.id IS NULL THEN 'NORMAL' ELSE 'TURBO' END AS tipo,
          r.estado_aprobacion AS estado,
          CASE WHEN r.estado_aprobacion = 'APROBADO' THEN COALESCE(inicial.publicada_en, r.publicado_en) END AS fecha,
          CASE WHEN r.estado_aprobacion = 'APROBADO' AND inicial.publicada_en IS NOT NULL THEN 'ACTIVACION'
            WHEN r.estado_aprobacion = 'APROBADO' AND r.publicado_en IS NOT NULL THEN 'PUBLICACION' END AS "tipoFecha",
          inicial.id AS "pagoId", inicial.referencia, inicial.estado AS "estadoPago",
          inicial.monto_centavos AS "montoCentavos", inicial.moneda
        FROM reportes r JOIN usuarios u ON u.id = r.usuario_id
        LEFT JOIN LATERAL (
          SELECT p.id, p.referencia, p.estado, p.monto_centavos, p.moneda, a.publicada_en
          FROM pagos p LEFT JOIN activaciones_turbo a ON a.pago_id = p.id AND a.reporte_id = r.id
          WHERE p.reporte_id = r.id AND p.usuario_id = r.usuario_id AND p.concepto = 'ALERTA_TURBO'
            AND p.moderacion_turbo IS NULL AND (r.publicado_en IS NULL OR p.creado_en <= r.publicado_en)
          ORDER BY (a.pago_id IS NOT NULL) DESC, (p.estado = 'APROBADO') DESC, p.id DESC LIMIT 1
        ) inicial ON true
        WHERE r.enviado_revision AND r.estado_aprobacion IN ('APROBADO', 'RECHAZADO')

        UNION ALL

        SELECT 'turbo:' || p.id, r.id, r.nombre, r.imagen_url, u.nombre, 'TURBO', p.moderacion_turbo,
          a.publicada_en, CASE WHEN a.pago_id IS NOT NULL THEN 'ACTIVACION' END,
          p.id, p.referencia, p.estado, p.monto_centavos, p.moneda
        FROM pagos p JOIN reportes r ON r.id = p.reporte_id AND r.usuario_id = p.usuario_id
        JOIN usuarios u ON u.id = r.usuario_id
        LEFT JOIN activaciones_turbo a ON a.pago_id = p.id AND a.reporte_id = r.id
        WHERE p.concepto = 'ALERTA_TURBO' AND p.moderacion_turbo IN ('APROBADO', 'RECHAZADO')
      ), filtradas AS (
        SELECT * FROM decisiones WHERE ($1::text IS NULL OR estado = $1) AND ($2::text IS NULL OR tipo = $2)
          AND ($3::date IS NULL OR (fecha AT TIME ZONE 'America/Bogota')::date = $3)
          AND ($4::text = '' OR "reporteId"::text = $4 OR strpos(lower(nombre), lower($4)) > 0
            OR strpos(lower(usuario), lower($4)) > 0)
      ), pagina AS (
        SELECT * FROM filtradas ORDER BY fecha DESC NULLS LAST, "reporteId" DESC, id DESC LIMIT $5 OFFSET $6
      )
      SELECT (SELECT count(*)::int FROM filtradas) AS total,
        COALESCE(jsonb_agg(pagina ORDER BY fecha DESC NULLS LAST, "reporteId" DESC, id DESC), '[]'::jsonb) AS datos
      FROM pagina
    `, [estado ?? null, tipo ?? null, fecha ?? null, typeof buscar === 'string' ? buscar.trim().replace(/^#(?=\d+$)/, '') : '', limite, (numeroPagina - 1) * limite]);
    return { ...resultado, pagina: numeroPagina, totalPaginas: Math.max(1, Math.ceil(resultado.total / limite)) };
  }

  async retirar(id: number) {
    const reporte = await this.reporteRepository.findOne({
      where: { id }, relations: { usuario: true },
    });
    if (!reporte) throw new NotFoundException('No se encontr? el reporte.');
    if (reporte.estado !== EstadoReporte.PUBLICO) {
      throw new ConflictException('Solo se puede retirar un reporte publicado.');
    }
    return this.guardarModeracion(reporte, { estado: EstadoReporte.CERRADO });
  }

  async moderarTurbo(reporteId: number, pagoId: number, decision?: EstadoAprobacionReporte) {
    if (decision !== EstadoAprobacionReporte.APROBADO && decision !== EstadoAprobacionReporte.RECHAZADO) {
      throw new BadRequestException('Selecciona una decisi?n de moderaci?n v?lida.');
    }
    return this.reporteRepository.manager.transaction(manager => this.moderarSolicitudTurbo(manager, reporteId, pagoId, decision));
  }

  private async moderarSolicitudTurbo(manager: EntityManager, reporteId: number, pagoId: number, decision: EstadoAprobacionReporte, ahora = new Date(), pagoExacto = false) {
    const [reporte] = await manager.query(`
      SELECT id, publicado_en FROM reportes WHERE id = $1 AND estado = 'PUBLICO' AND estado_aprobacion = 'APROBADO'
        AND ${publicacionVigenteSql('publicado_en')} FOR UPDATE`, [reporteId]);
    if (!reporte) throw new ConflictException('El reporte ya no está publicado.');
    if (decision === EstadoAprobacionReporte.APROBADO &&
        (!reporte.publicado_en || finPublicacion(reporte.publicado_en).getTime() < ahora.getTime() + DURACION_TURBO_MS)) {
      throw new ConflictException('El reporte no tiene siete días de vigencia pública disponibles.');
    }
    const [pagos] = await manager.query(`
      UPDATE pagos SET moderacion_turbo = $3 WHERE id = $1 AND reporte_id = $2
        AND concepto = 'ALERTA_TURBO' AND moderacion_turbo = 'PENDIENTE'
        AND estado IN ('PENDIENTE', 'APROBADO') RETURNING id`, [pagoId, reporteId, decision]);
    if (!pagos?.length) throw new ConflictException('La solicitud Turbo ya no está pendiente.');
    if (decision === EstadoAprobacionReporte.APROBADO) await activarTurbo(manager, reporteId, ahora, pagoExacto ? pagoId : undefined);
    return { id: pagoId, moderacionTurbo: decision };
  }

  private async cargarPagoNotificado(id: string) {
    const aviso = this.notificaciones.obtenerAvisoPagoTurbo(id);
    const pago = await this.reporteRepository.manager.findOne(Pago, {
      where: { referencia: aviso.referencia, concepto: ConceptoPago.ALERTA_TURBO },
      relations: { reporte: { usuario: true }, usuario: true },
    });
    if (!pago?.reporte || pago.reporte.id !== aviso.reporteId || pago.usuario.id !== pago.reporte.usuario.id) {
      throw new NotFoundException('El pago no corresponde al reporte de esta notificación.');
    }
    return { pago, reporte: pago.reporte };
  }

  private condicionesTurboNotificado(reporte: Reporte, pago: Pago, ahora: Date) {
    if (reporte.tipo !== TipoReporte.PERDIDA || !reporte.enviadoRevision ||
        pago.estado !== EstadoPago.APROBADO || !pago.wompiTransactionId || pago.montoCentavos !== PRECIO_TURBO_CENTAVOS ||
        pago.moneda !== 'COP' || turboActivo(reporte, ahora) ||
        (reporte.turboActivadaEn && pago.creadoEn <= reporte.turboActivadaEn)) return false;

    if (reporte.estado === EstadoReporte.PENDIENTE) {
      return pago.moderacionTurbo === null &&
        (reporte.estadoAprobacion === EstadoAprobacionReporte.PENDIENTE || reporte.estadoAprobacion === EstadoAprobacionReporte.APROBADO);
    }
    return reporte.estado === EstadoReporte.PUBLICO && reporte.estadoAprobacion === EstadoAprobacionReporte.APROBADO &&
      pago.moderacionTurbo === EstadoAprobacionReporte.PENDIENTE && reporte.publicadoEn !== null &&
      finPublicacion(reporte.publicadoEn).getTime() >= ahora.getTime() + DURACION_TURBO_MS;
  }

  async detalleTurboNotificado(id: string) {
    const { pago, reporte } = await this.cargarPagoNotificado(id);
    const [activacion] = await this.reporteRepository.query('SELECT 1 FROM activaciones_turbo WHERE pago_id = $1', [pago.id]);
    return {
      reporte: this.serializarReporte(reporte),
      versionReporte: this.versionRevisionTurbo(reporte),
      pago: { estado: pago.estado, referencia: pago.referencia, montoCentavos: pago.montoCentavos, moneda: pago.moneda, transaccion: pago.wompiTransactionId },
      puedeConfirmar: !activacion && this.condicionesTurboNotificado(reporte, pago, new Date()),
    };
  }

  private versionRevisionTurbo({ usuario, ...campos }: Reporte): string {
    // Cada imagen se almacena con una identidad nueva y sin sobrescritura.
    const datos = Object.entries({ ...campos, usuarioId: usuario.id }).sort(([a], [b]) => a.localeCompare(b));
    return createHash('sha256').update(JSON.stringify(datos)).digest('hex');
  }

  async publicarTurboNotificado(id: string, versionReporte: unknown) {
    if (typeof versionReporte !== 'string' || !/^[a-f0-9]{64}$/.test(versionReporte)) {
      throw new BadRequestException('Primero revisa el contenido del reporte.');
    }
    const { pago, reporte } = await this.cargarPagoNotificado(id);
    const transaccion = await this.pagosService.verificarPagoTurboAdministrativo(pago);
    return this.reporteRepository.manager.transaction(async manager => {
      // El webhook usa el mismo orden de bloqueo: reporte, luego pago.
      await manager.query('SELECT id FROM reportes WHERE id = $1 FOR UPDATE', [reporte.id]);
      await manager.query('SELECT id FROM pagos WHERE id = $1 FOR UPDATE', [pago.id]);
      const actual = await manager.findOne(Reporte, { where: { id: reporte.id }, relations: { usuario: true } });
      const pagoActual = await manager.findOne(Pago, { where: { id: pago.id }, relations: { reporte: true, usuario: true } });
      if (!actual || !pagoActual || pagoActual.reporte?.id !== actual.id || pagoActual.usuario.id !== actual.usuario.id ||
          pagoActual.concepto !== ConceptoPago.ALERTA_TURBO || pagoActual.estado !== EstadoPago.APROBADO ||
          pagoActual.wompiTransactionId !== transaccion || pagoActual.referencia !== pago.referencia ||
          pagoActual.montoCentavos !== pago.montoCentavos || pagoActual.moneda !== pago.moneda) {
        throw new ConflictException('El pago o el reporte cambiaron. Vuelve a revisar la notificación.');
      }

      const ahora = new Date();
      const [activacion] = await manager.query(`
        SELECT publicada_en, contenido->'revisionAdminTurbo' AS revision
        FROM activaciones_turbo WHERE pago_id = $1 AND reporte_id = $2`, [pago.id, actual.id]);
      const versionActual = this.versionRevisionTurbo(actual);
      const reintento = activacion?.revision?.revisada === versionReporte && activacion.revision.publicada === versionActual;
      if (!reintento && versionReporte !== versionActual) {
        throw new ConflictException({
          code: 'REPORTE_MODIFICADO',
          message: 'El reporte ha sido modificado desde tu última revisión. Por favor, revisa nuevamente su contenido antes de confirmar la publicación.',
        });
      }
      if (activacion) {
        if (!turboActivo(actual, ahora) || actual.turboActivadaEn?.getTime() !== new Date(activacion.publicada_en).getTime()) {
          throw new ConflictException('Este pago ya se utilizó en una activación anterior.');
        }
        if (reintento) return { reporteId: actual.id, leida: true };
      } else {
        if (!this.condicionesTurboNotificado(actual, pagoActual, ahora)) {
          throw new ConflictException('El reporte o la solicitud Turbo ya no se pueden aprobar.');
        }
        if (actual.estado === EstadoReporte.PENDIENTE) {
          await this.guardarModeracion(actual, {
            estado: EstadoReporte.PUBLICO,
            estadoAprobacion: EstadoAprobacionReporte.APROBADO,
            publicadoEn: actual.publicadoEn ?? ahora,
          }, { manager, pagoId: pago.id, ahora });
        } else {
          await this.moderarSolicitudTurbo(manager, actual.id, pago.id, EstadoAprobacionReporte.APROBADO, ahora, true);
        }
      }

      const publicado = activacion ? actual : await manager.findOneOrFail(Reporte, {
        where: { id: actual.id }, relations: { usuario: true },
      });
      // La constancia de lectura se confirma con la publicación y permanece disponible en los reintentos.
      const leidas = await manager.query(`
        WITH leida AS (
          UPDATE activaciones_turbo SET contenido = contenido || jsonb_build_object(
            'notificacionAdminLeida', $3::text,
            'revisionAdminTurbo', jsonb_build_object('revisada', $4::text, 'publicada', $5::text)
          )
          WHERE pago_id = $1 AND reporte_id = $2 RETURNING pago_id
        ) SELECT pago_id FROM leida`, [pago.id, actual.id, pago.referencia, versionReporte, this.versionRevisionTurbo(publicado)]);
      if (!leidas.length) throw new ConflictException('No se completó la activación Turbo. No se guardaron cambios.');
      return { reporteId: actual.id, leida: true };
    });
  }

  async obtenerTurboDestacadas() {
    const [tablas] = await this.reporteRepository.query(
      "SELECT to_regclass('activaciones_turbo') IS NOT NULL AS habilitado",
    );
    if (!tablas.habilitado) return [];

    return this.reporteRepository.query(`
      SELECT reporte.id, reporte.nombre, reporte.barrio_sector AS "barrioSector",
             reporte.imagen_url AS "imagenUrl", reporte.turbo_vence_en AS "venceEn"
      FROM reportes reporte
      WHERE ${vigenciaTurboSql}
        AND EXISTS (
          SELECT 1 FROM activaciones_turbo a
          JOIN pagos p ON p.id = a.pago_id AND p.reporte_id = a.reporte_id
          WHERE a.reporte_id = reporte.id AND a.publicada_en = reporte.turbo_activada_en
            AND p.usuario_id = reporte.usuario_id AND p.concepto = 'ALERTA_TURBO'
            AND p.estado = 'APROBADO' AND p.wompi_transaction_id IS NOT NULL
            AND p.monto_centavos = 1500000 AND p.moneda = 'COP'
        )
      ORDER BY reporte.turbo_activada_en DESC, reporte.id DESC
    `);
  }

  async obtenerPublicos(filtros: FiltrarReportesDto) {
    const pagina = filtros.pagina ?? 1;
    const limite = filtros.limite ?? 50;

    const consulta = this.reporteRepository.createQueryBuilder('reporte')
      .leftJoin('reporte.usuario', 'usuario')
      .addSelect('usuario.id')
      .where('reporte.estado = :estado AND reporte.estado_aprobacion = :aprobado', {
        estado: EstadoReporte.PUBLICO, aprobado: EstadoAprobacionReporte.APROBADO,
      });
    consulta.andWhere(publicacionVigenteSql('reporte.publicado_en'));
    if (filtros.tipo) consulta.andWhere('reporte.tipo = :tipo', { tipo: filtros.tipo });
    if (filtros.especie) consulta.andWhere('lower(reporte.especie) = lower(:especie)', { especie: filtros.especie });
    if (filtros.barrioSector) consulta.andWhere('strpos(lower(reporte.barrio_sector), lower(:barrio)) > 0', { barrio: filtros.barrioSector });
    const ciudad = filtros.ciudad?.trim();
    if (ciudad) {
      const normalizarCiudad = (valor: string) =>
        `lower(translate(normalize(btrim(regexp_replace(${valor}, '[[:space:]]+', ' ', 'g'))), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu'))`;
      consulta.andWhere(
        `${normalizarCiudad('reporte.ciudad')} = ${normalizarCiudad('CAST(:ciudad AS text)')}`,
        { ciudad },
      );
    }
    const busqueda = filtros.busqueda?.trim();
    if (busqueda) {
      consulta.andWhere(`(
        strpos(lower(reporte.nombre), lower(:busqueda)) > 0 OR
        strpos(lower(reporte.descripcion), lower(:busqueda)) > 0 OR
        strpos(lower(reporte.barrio_sector), lower(:busqueda)) > 0
      )`, { busqueda });
    }
    const [reportes, total] = await consulta
      .addSelect(`CASE WHEN ${vigenciaTurboSql} THEN reporte.turbo_activada_en END`, 'prioridad_turbo')
      .orderBy('prioridad_turbo', 'DESC', 'NULLS LAST')
      .addOrderBy('COALESCE(reporte.publicado_en, reporte.creado_en)', 'DESC')
      .addOrderBy('reporte.id', 'DESC')
      .offset((pagina - 1) * limite)
      .limit(limite)
      .getManyAndCount();

    return { datos: reportes.map(reporte => this.serializarReportePublico(reporte)), total, pagina, limite, totalPaginas: Math.ceil(total / limite) };
  }

  // OBTENER REPORTES DEL CIUDADANO
  async obtenerMisReportes(usuarioId: number) {
    const reportes = await this.reporteRepository.find({
      where: {
        usuario: { id: usuarioId },
      },
      relations: {
        usuario: true,
      },
      order: {
        creadoEn: 'DESC',
      },
    });
    const pagos: { reporte_id: number; estado: EstadoPago; monto_centavos: number }[] = await this.reporteRepository.manager.query(
      `SELECT DISTINCT ON (reporte_id) reporte_id, estado, monto_centavos
       FROM pagos WHERE usuario_id = $1 AND concepto = 'ALERTA_TURBO'
       ORDER BY reporte_id, id DESC`, [usuarioId],
    );
    const porReporte = new Map(pagos.map(pago => [pago.reporte_id, pago]));
    return reportes.map(reporte => {
      const pago = porReporte.get(reporte.id);
      return {
        ...this.serializarReporte(reporte),
        alertaTurbo: pago || reporte.turboActivadaEn ? {
          estado: turboActivo(reporte) ? 'ACTIVA' : reporte.turboActivadaEn && pago?.estado !== EstadoPago.PENDIENTE ? 'FINALIZADA' : 'PENDIENTE',
          activadaEn: reporte.turboActivadaEn,
          venceEn: reporte.turboVenceEn,
          estadoPago: pago?.estado ?? null,
          montoCentavos: pago?.estado === EstadoPago.APROBADO ? pago.monto_centavos : null,
        } : null,
      };
    });
  }

  // OBTENER UN REPORTE POR ID
  async obtenerPorId(
    id: number,
    usuarioId?: number,
    esAdmin = false,
  ) {
    const reporte = await this.reporteRepository.findOne({
      where: { id },
      relations: {
        usuario: true,
      },
    });

    if (!reporte) {
      throw new NotFoundException('No se encontró el reporte.');
    }

    const esPublico =
      reporte.estado === EstadoReporte.PUBLICO &&
      reporte.estadoAprobacion === EstadoAprobacionReporte.APROBADO &&
      (reporte.publicadoEn == null || finPublicacion(reporte.publicadoEn).getTime() > Date.now());

    const esPropietario = reporte.usuario.id === usuarioId;

    if (!esPublico && !esPropietario && !esAdmin) {
      throw new ForbiddenException(
        'No tienes permiso para consultar este reporte.',
      );
    }

    return esPropietario || esAdmin
      ? this.serializarReporte(reporte)
      : this.serializarReportePublico(reporte);
  }

  private serializarReportePublico(entidad: Reporte) {
    const { usuario, turboActivadaEn, turboVenceEn, ...reporte } = entidad;
    return { ...reporte, esTurbo: turboActivo(entidad), usuario: { id: usuario.id } };
  }

  private serializarReporte(entidad: Reporte) {
    const { usuario, turboActivadaEn, turboVenceEn, ...reporte } = entidad;
    return { ...reporte, esTurbo: turboActivo(entidad), usuario: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo } };
  }

  // ACTUALIZAR REPORTE
  async actualizar(
    id: number,
    dto: ActualizarReporteDto,
    usuarioId: number,
    esAdmin = false,
  ) {
    const reporte = await this.reporteRepository.findOne({
      where: { id },
      relations: {
        usuario: true,
      },
    });

    if (!reporte) {
      throw new NotFoundException('No se encontró el reporte.');
    }

    const esPropietario = reporte.usuario.id === usuarioId;

    if (!esAdmin && !esPropietario) {
      throw new ForbiddenException(
        'No tienes permiso para modificar este reporte.',
      );
    }
    const campos = (Object.keys(dto) as (keyof ActualizarReporteDto)[])
      .filter((campo) => dto[campo] !== undefined);

    if (esAdmin) {
      const decision = dto.estadoAprobacion;
      if (
        campos.length !== 1 ||
        (decision !== EstadoAprobacionReporte.APROBADO && decision !== EstadoAprobacionReporte.RECHAZADO)
      ) {
        throw new ForbiddenException('El administrador solo puede aprobar o rechazar la publicación.');
      }
      const pendiente = reporte.enviadoRevision && reporte.estado === EstadoReporte.PENDIENTE &&
        reporte.estadoAprobacion === EstadoAprobacionReporte.PENDIENTE;
      if (!pendiente) {
        throw new ConflictException('El reporte ya no está disponible para esta acción.');
      }
      return this.guardarModeracion(reporte, {
        estadoAprobacion: decision,
        ...(decision === EstadoAprobacionReporte.APROBADO && { publicadoEn: reporte.publicadoEn ?? new Date() }),
        estado: decision === EstadoAprobacionReporte.APROBADO ? EstadoReporte.PUBLICO : EstadoReporte.RECHAZADO,
      });
    }

    if (dto.estadoAprobacion !== undefined) {
      throw new ForbiddenException(
        'Solo un administrador puede modificar la aprobación.',
      );
    }

    if (dto.estado) {
      if (![EstadoReporte.RESUELTO, EstadoReporte.CERRADO].includes(dto.estado)) {
        throw new ForbiddenException(
          'El propietario solo puede marcar su reporte como RESUELTO o CERRADO.',
        );
      }
      if (reporte.estadoAprobacion !== EstadoAprobacionReporte.APROBADO ||
        ![EstadoReporte.PUBLICO, EstadoReporte.RESUELTO].includes(reporte.estado)) {
        throw new ConflictException('Solo puedes resolver o cerrar un reporte aprobado.');
      }
      if (campos.length !== 1) {
        throw new BadRequestException('Actualiza el estado por separado de los datos del reporte.');
      }
      return this.guardarModeracion(reporte, { estado: dto.estado });
    }

    if (![EstadoReporte.PENDIENTE, EstadoReporte.RECHAZADO].includes(reporte.estado)) {
      throw new ConflictException('Solo puedes editar los datos de un reporte pendiente o rechazado.');
    }

    if (dto.tipo !== undefined) reporte.tipo = dto.tipo;
    if (dto.nombre !== undefined) reporte.nombre = dto.nombre.trim();
    if (dto.especie !== undefined) reporte.especie = dto.especie;
    if (dto.raza !== undefined) reporte.raza = dto.raza;
    if (dto.color !== undefined) reporte.color = dto.color;
    if (dto.tamano !== undefined) reporte.tamano = dto.tamano;
    if (dto.sexo !== undefined) reporte.sexo = dto.sexo;
    if (dto.edad !== undefined) reporte.edad = dto.edad;

    if (dto.descripcion !== undefined) {
      reporte.descripcion = dto.descripcion.trim();
    }

    if (dto.fechaEvento !== undefined) {
      reporte.fechaEvento = dto.fechaEvento;
    }

    if (dto.barrioSector !== undefined) {
      reporte.barrioSector = dto.barrioSector.trim();
    }
    if (dto.departamento !== undefined) reporte.departamento = dto.departamento;
    if (dto.ciudad !== undefined) reporte.ciudad = dto.ciudad;

    if (dto.latitud !== undefined) reporte.latitud = dto.latitud;
    if (dto.longitud !== undefined) reporte.longitud = dto.longitud;
    if (dto.direccion !== undefined) reporte.direccion = dto.direccion;
    if (dto.referencia !== undefined) reporte.referencia = dto.referencia;
    if (dto.recompensa !== undefined) {
      reporte.recompensa = dto.recompensa ? Number(dto.recompensa) : null;
    }

    const cambios = Object.fromEntries(
      campos.map((campo) => [campo, reporte[campo]]),
    ) as Partial<Omit<Reporte, 'usuario'>>;
    if (!Object.keys(cambios).length) return this.serializarReporte(reporte);
    return this.guardarModeracion(reporte, cambios);
  }

  private async guardarModeracion(
    reporte: Reporte,
    cambios: Partial<Omit<Reporte, 'usuario'>>,
    turbo?: { manager: EntityManager; pagoId: number; ahora: Date },
  ) {
    const condicion = {
      id: reporte.id,
      estado: reporte.estado,
      estadoAprobacion: reporte.estadoAprobacion,
      enviadoRevision: reporte.enviadoRevision,
    };
    const aplicar = async (repositorio: Repository<Reporte>, valores = cambios) => {
      const resultado = await repositorio.update(condicion, valores);
      if (!resultado.affected) {
        throw new ConflictException('El reporte cambió. Recarga la página e intenta de nuevo.');
      }
    };
    if (cambios.estado === EstadoReporte.PUBLICO) {
      const publicar = async (manager: EntityManager) => {
        const repositorio = manager.getRepository(Reporte);
        await manager.query('SELECT id FROM reportes WHERE id = $1 FOR UPDATE', [reporte.id]);
        const [pago] = await manager.query(`
          SELECT EXISTS (SELECT 1 FROM pagos WHERE reporte_id = $1 AND concepto = 'ALERTA_TURBO') AS turbo`, [reporte.id]);
        await aplicar(repositorio, pago.turbo ? {
          ...cambios, estado: EstadoReporte.PENDIENTE, publicadoEn: reporte.publicadoEn ?? null,
        } : cambios);
        await activarTurbo(manager, reporte.id, turbo?.ahora, turbo?.pagoId);
        return this.serializarReporte(await repositorio.findOneOrFail({
          where: { id: reporte.id }, relations: { usuario: true },
        }));
      };
      return turbo ? publicar(turbo.manager) : this.reporteRepository.manager.transaction(publicar);
    }
    await aplicar(this.reporteRepository);
    return this.serializarReporte({ ...reporte, ...cambios });
  }
}
