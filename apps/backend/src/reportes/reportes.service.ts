import { activarTurbo, turboActivo, vigenciaTurboSql } from '../notificaciones/activacion-turbo';

import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  Reporte,
  EstadoAprobacionReporte,
  EstadoReporte,
} from './reporte.entity';

import { Usuario } from '../usuarios/usuario.entity';

import { CrearReporteDto } from './dto/crear-reporte.dto';
import { ActualizarReporteDto } from './dto/actualizar-reporte.dto';
import { FiltrarReportesDto } from './dto/filtrar-reportes.dto';

import { AlmacenamientoService } from './almacenamiento.service';
import { PagosService } from '../pagos/pagos.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { DURACION_TURBO_MS, finPublicacion, publicacionVigenteSql } from './vigencia-publicacion';
import { EstadoPago } from '../pagos/pago.entity';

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
  async obtenerParaModeracion() {
    const reportes = await this.reporteRepository.find({
      where: { enviadoRevision: true },
      relations: { usuario: true },
      order: { creadoEn: 'DESC' },
    });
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
    return reportes.map(reporte => ({
      ...this.serializarReporte(reporte), solicitudesTurbo: porReporte.get(reporte.id) ?? [],
    }));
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
    return this.reporteRepository.manager.transaction(async manager => {
      const [reporte] = await manager.query(`
        SELECT id, publicado_en FROM reportes WHERE id = $1 AND estado = 'PUBLICO' AND estado_aprobacion = 'APROBADO'
          AND ${publicacionVigenteSql('publicado_en')} FOR UPDATE`, [reporteId]);
      if (!reporte) throw new ConflictException('El reporte ya no est? publicado.');
      if (decision === EstadoAprobacionReporte.APROBADO &&
          (!reporte.publicado_en || finPublicacion(reporte.publicado_en).getTime() < Date.now() + DURACION_TURBO_MS)) {
        throw new ConflictException('El reporte no tiene siete d?as de vigencia p?blica disponibles.');
      }
      const [pagos] = await manager.query(`
        UPDATE pagos SET moderacion_turbo = $3 WHERE id = $1 AND reporte_id = $2
          AND concepto = 'ALERTA_TURBO' AND moderacion_turbo = 'PENDIENTE'
          AND estado IN ('PENDIENTE', 'APROBADO') RETURNING id`, [pagoId, reporteId, decision]);
      if (!pagos?.length) throw new ConflictException('La solicitud Turbo ya no est? pendiente.');
      if (decision === EstadoAprobacionReporte.APROBADO) await activarTurbo(manager, reporteId);
      return { id: pagoId, moderacionTurbo: decision };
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
      return this.reporteRepository.manager.transaction(async manager => {
        const repositorio = manager.getRepository(Reporte);
        await manager.query('SELECT id FROM reportes WHERE id = $1 FOR UPDATE', [reporte.id]);
        const [pago] = await manager.query(`
          SELECT EXISTS (SELECT 1 FROM pagos WHERE reporte_id = $1 AND concepto = 'ALERTA_TURBO') AS turbo`, [reporte.id]);
        await aplicar(repositorio, pago.turbo ? {
          ...cambios, estado: EstadoReporte.PENDIENTE, publicadoEn: reporte.publicadoEn ?? null,
        } : cambios);
        await activarTurbo(manager, reporte.id);
        return this.serializarReporte(await repositorio.findOneOrFail({
          where: { id: reporte.id }, relations: { usuario: true },
        }));
      });
    }
    await aplicar(this.reporteRepository);
    return this.serializarReporte({ ...reporte, ...cambios });
  }
}
