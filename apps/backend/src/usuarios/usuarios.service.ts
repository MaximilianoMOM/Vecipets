
import {
  Injectable,
  Logger,
  BadRequestException,
  ConflictException,
  NotFoundException,
  InternalServerErrorException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  randomInt,
  createHash,
  createHmac,
  timingSafeEqual,
} from 'crypto';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'express';

import { Usuario } from './usuario.entity';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { LoginDto } from './dto/login.dto';
import { RestablecerContrasenaDto } from './dto/restablecer-contrasena.dto';
import { CorreoService } from './correo.service';
import {
  enlaceSocialValido,
  mensajeSinRedes,
  redesSociales,
  type RedSocial,
  type SolicitudEstablecimiento,
} from './solicitud-establecimiento';

const VIGENCIA_VERIFICACION_MS = 5 * 60_000;
const ESPERA_REENVIO_MS = 60_000;
const MAX_REENVIOS_DIARIOS = 5;
const MAX_INTENTOS_VERIFICACION = 3;

const fechaBogota = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  dateStyle: 'short',
});

const RESPUESTA_VERIFICACION =
  'Si el correo necesita verificación y la solicitud está disponible, recibirás un código. Revisa también el correo no deseado.';

const ERROR_CODIGO_RECUPERACION =
  'El correo o el código no son válidos. Si el código venció o agotaste los intentos, solicita otro cuando esté disponible.';

const ERROR_CODIGO_VERIFICACION =
  'El correo o el código no son válidos. Si el código venció o agotaste los intentos, solicita uno nuevo.';

@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuariosRepository: Repository<Usuario>,
    private readonly correoService: CorreoService,
    private readonly jwtService: JwtService,
  ) {}

  private establecerCookieSesion(
    respuesta: Response,
    accessToken: string,
  ): void {
    const esProduccion = process.env.NODE_ENV === 'production';

    respuesta.cookie('vecipets_access_token', accessToken, {
      httpOnly: true,
      secure: esProduccion,
      sameSite: esProduccion ? 'none' : 'lax',
      path: '/',
      maxAge: 24 * 60 * 60 * 1000,
    });
  }

  // OBTENER TODOS LOS USUARIOS
  async obtenerTodos() {
    const usuarios = await this.usuariosRepository.find();

    return usuarios.map((usuario) => ({
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
      rol: usuario.rol,
      estadoAprobacion: usuario.estadoAprobacion,
      correoVerificado: usuario.correoVerificado,
      solicitudEstablecimiento: usuario.solicitudEstablecimiento,
    }));
  }

  // OBTENER USUARIO POR ID
  async obtenerPorId(id: number) {
    const usuario = await this.usuariosRepository.findOneBy({ id });

    if (!usuario) {
      return null;
    }

    return {
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
      rol: usuario.rol,
      estadoAprobacion: usuario.estadoAprobacion,
      correoVerificado: usuario.correoVerificado,
    };
  }

  // SUSPENDER O REACTIVAR USUARIO
  async cambiarSuspension(id: number, suspendido: boolean) {
    const anterior = suspendido ? 'APROBADO' : 'INACTIVO';
    const siguiente = suspendido ? 'INACTIVO' : 'APROBADO';

    const resultado = await this.usuariosRepository
      .createQueryBuilder()
      .update(Usuario)
      .set({ estadoAprobacion: siguiente })
      .where({ id, estadoAprobacion: anterior })
      .andWhere('rol <> :rol', { rol: 'ADMINISTRADOR' })
      .execute();

    if (resultado.affected) {
      return { id, estadoAprobacion: siguiente };
    }

    const usuario = await this.obtenerPorId(id);

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    if (usuario.rol === 'ADMINISTRADOR') {
      throw new ForbiddenException(
        'No se pueden suspender cuentas de administrador.',
      );
    }

    if (usuario.estadoAprobacion !== siguiente) {
      throw new ConflictException(
        'El estado actual de la cuenta no permite esta acción.',
      );
    }

    return { id, estadoAprobacion: siguiente };
  }

  // APROBAR O RECHAZAR ALIADOS
  async moderarAliado(
    id: number,
    estado: 'APROBADO' | 'RECHAZADO',
  ) {
    const cuentaModerada = await this.usuariosRepository.manager.transaction(
      async (manager) => {
        const resultado = await manager.update(
          Usuario,
          {
            id,
            rol: In(['REFUGIO', 'VETERINARIA']),
            estadoAprobacion: 'PENDIENTE',
          },
          { estadoAprobacion: estado },
        );

        return resultado.affected ? manager.findOneBy(Usuario, { id }) : null;
      },
    );

    if (cuentaModerada) {
      void this.correoService.enviarDecisionSolicitud(cuentaModerada, estado);
      return { id, estadoAprobacion: estado };
    }

    const cuenta = await this.obtenerPorId(id);

    if (!cuenta) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    if (
      cuenta.rol !== 'REFUGIO' &&
      cuenta.rol !== 'VETERINARIA'
    ) {
      throw new ForbiddenException(
        'La cuenta no corresponde a un aliado.',
      );
    }

    if (cuenta.estadoAprobacion !== estado) {
      throw new ConflictException(
        'La solicitud del aliado ya fue revisada.',
      );
    }

    return { id, estadoAprobacion: estado };
  }

  private comprobarAcceso(estadoAprobacion: string): void {
    if (estadoAprobacion === 'INACTIVO') {
      throw new ForbiddenException(
        'Tu cuenta está suspendida. Contacta con VeciPets.',
      );
    }

    if (estadoAprobacion === 'RECHAZADO') {
      throw new ForbiddenException(
        'La solicitud de tu cuenta fue rechazada. Contacta con VeciPets.',
      );
    }

    if (estadoAprobacion !== 'APROBADO') {
      throw new ForbiddenException(
        'Tu cuenta está pendiente de aprobación por el administrador.',
      );
    }
  }

  // REGISTRO
  async crear(
    datos: CrearUsuarioDto,
  ): Promise<{ mensaje: string }> {
    const solicitudEstablecimiento =
      datos.rol === 'CIUDADANO'
        ? null
        : this.validarEstablecimiento(datos.establecimiento);

    const correo = datos.correo.trim().toLowerCase();

    const codigo = this.nuevoCodigo(correo, 'verificar');
    const passwordHash = await bcrypt.hash(datos.password, 12);
    const ahora = new Date();

    const insercion = await this.usuariosRepository
      .createQueryBuilder()
      .insert()
      .into(Usuario)
      .values({
        nombre: datos.nombre.trim(),
        correo,
        passwordHash,
        rol: datos.rol,
        solicitudEstablecimiento: solicitudEstablecimiento && {
          ...solicitudEstablecimiento,
          fechaRegistro: ahora.toISOString(),
        },
        estadoAprobacion:
          datos.rol === 'CIUDADANO' ? 'APROBADO' : 'PENDIENTE',
        correoVerificado: false,
        codigoVerificacionHash: codigo.hash,
        codigoVerificacionExpira: new Date(
          ahora.getTime() + VIGENCIA_VERIFICACION_MS,
        ),
        verificacionUltimoEnvio: ahora,
      })
      .orIgnore()
      .returning('id')
      .execute();

    if (insercion.raw.length > 0) {
      this.enviarVerificacionEnSegundoPlano(
        correo,
        codigo.valor,
      );
    }

    return { mensaje: RESPUESTA_VERIFICACION };
  }

  // REENVIAR CÓDIGO DE VERIFICACIÓN
  async reenviarVerificacion(
    correo: string,
  ): Promise<{ mensaje: string; esperaSegundos: number }> {
    const normalizado = correo.trim().toLowerCase();

    const codigo =
      await this.usuariosRepository.manager.transaction(
        async (manager) => {
          const usuario = await manager.findOne(Usuario, {
            where: { correo: normalizado },
            lock: { mode: 'pessimistic_write' },
          });

          if (!usuario || usuario.correoVerificado) {
            return null;
          }

          const ahora = new Date();
          const ultimo = usuario.verificacionUltimoEnvio;

          if (
            ultimo &&
            ahora.getTime() - ultimo.getTime() < ESPERA_REENVIO_MS
          ) {
            return null;
          }

          const reenviados =
            ultimo &&
            fechaBogota.format(ultimo) === fechaBogota.format(ahora)
              ? usuario.verificacionReenviosDiarios
              : 0;

          if (reenviados >= MAX_REENVIOS_DIARIOS) {
            return null;
          }

          const nuevo = this.nuevoCodigo(
            normalizado,
            'verificar',
            usuario.codigoVerificacionHash,
          );

          await manager.update(Usuario, usuario.id, {
            codigoVerificacionHash: nuevo.hash,
            codigoVerificacionExpira: new Date(
              ahora.getTime() + VIGENCIA_VERIFICACION_MS,
            ),
            intentosVerificacion: 0,
            verificacionUltimoEnvio: ahora,
            verificacionReenviosDiarios: reenviados + 1,
          });

          return nuevo.valor;
        },
      );

    if (codigo) {
      this.enviarVerificacionEnSegundoPlano(
        normalizado,
        codigo,
      );
    }

    return {
      mensaje: RESPUESTA_VERIFICACION,
      esperaSegundos: ESPERA_REENVIO_MS / 1000,
    };
  }

  // ENVÍO DE CORREO EN SEGUNDO PLANO
  private enviarVerificacionEnSegundoPlano(
    correo: string,
    codigo: string,
  ): void {
    // La respuesta HTTP es la misma aunque el proveedor
    // rechace o demore el envío.

    void this.correoService
      .enviarCodigo(correo, codigo)
      .catch(() => {
        this.logger.warn(
          'No se pudo entregar un código de verificación.',
        );
      });
  }

  // PROTEGER CÓDIGOS MEDIANTE HASH
  private hashCodigo(
    correo: string,
    codigo: string,
    proposito: 'verificar' | 'recuperar',
    anterior?: string | null,
  ): string {
    if (anterior && /^[a-f0-9]{64}$/.test(anterior)) {
      return createHash('sha256')
        .update(codigo)
        .digest('hex');
    }

    const secreto = process.env.JWT_SECRET;

    if (!secreto) {
      throw new InternalServerErrorException(
        'La verificación no está disponible.',
      );
    }

    return (
      'v1:' +
      createHmac('sha256', secreto)
        .update(
          'vecipets:' +
            proposito +
            ':' +
            correo +
            ':' +
            codigo,
        )
        .digest('hex')
    );
  }

  // GENERAR CÓDIGO DE SEIS DÍGITOS
  private nuevoCodigo(
    correo: string,
    proposito: 'verificar' | 'recuperar',
    anterior?: string | null,
  ) {
    let valor: string;

    do {
      valor = String(randomInt(100000, 1000000));
    } while (
      anterior &&
      this.hashCodigo(
        correo,
        valor,
        proposito,
        anterior,
      ) === anterior
    );

    return {
      valor,
      hash: this.hashCodigo(correo, valor, proposito),
    };
  }

  // VALIDAR VETERINARIAS Y REFUGIOS
  private validarEstablecimiento(
    datos: unknown,
  ): SolicitudEstablecimiento {
    const campos =
      datos &&
      typeof datos === 'object' &&
      !Array.isArray(datos)
        ? (datos as Record<string, unknown>)
        : {};

    const nombre =
      typeof campos.nombre === 'string'
        ? campos.nombre.trim()
        : '';

    const direccion =
      typeof campos.direccion === 'string'
        ? campos.direccion.trim()
        : '';

    if (!nombre || nombre.length > 100) {
      throw new BadRequestException(
        'Ingresa el nombre del establecimiento (máximo 100 caracteres).',
      );
    }

    if (!direccion || direccion.length > 180) {
      throw new BadRequestException(
        'Ingresa la dirección del establecimiento (máximo 180 caracteres).',
      );
    }

    const solicitud: SolicitudEstablecimiento = {
      nombre,
      direccion,
    };

    let tieneRed = false;

    for (const red of Object.keys(redesSociales) as RedSocial[]) {
      const valor = campos[red];

      if (
        valor == null ||
        (typeof valor === 'string' && !valor.trim())
      ) {
        continue;
      }

      if (
        typeof valor !== 'string' ||
        !enlaceSocialValido(valor.trim(), red)
      ) {
        throw new BadRequestException(
          'Ingresa un enlace válido de ' +
            redesSociales[red] +
            '.',
        );
      }

      solicitud[red] = valor.trim();
      tieneRed = true;
    }

    if (!tieneRed) {
      throw new BadRequestException(mensajeSinRedes);
    }

    return solicitud;
  }

  // VERIFICACIÓN DEL CORREO
  async verificarCorreo(
    correo: string,
    codigo: string,
  ): Promise<{
    mensaje: string;
    estadoAprobacion?: string;
  }> {
    const normalizado = correo.trim().toLowerCase();

    const usuarioVerificado =
      await this.usuariosRepository.manager.transaction(
        async (manager) => {
          const usuario = await manager.findOne(Usuario, {
            where: { correo: normalizado },
            lock: { mode: 'pessimistic_write' },
          });

          if (
            !usuario ||
            usuario.correoVerificado ||
            !usuario.codigoVerificacionHash ||
            !usuario.codigoVerificacionExpira ||
            usuario.codigoVerificacionExpira.getTime() <=
              Date.now() ||
            usuario.intentosVerificacion >=
              MAX_INTENTOS_VERIFICACION
          ) {
            return null;
          }

          const esperado = Buffer.from(
            usuario.codigoVerificacionHash,
          );

          const recibido = Buffer.from(
            this.hashCodigo(
              normalizado,
              codigo,
              'verificar',
              usuario.codigoVerificacionHash,
            ),
          );

          if (
            esperado.length !== recibido.length ||
            !timingSafeEqual(esperado, recibido)
          ) {
            await manager.update(Usuario, usuario.id, {
              intentosVerificacion:
                usuario.intentosVerificacion + 1,
            });

            return null;
          }

          await manager.update(Usuario, usuario.id, {
            correoVerificado: true,
            codigoVerificacionHash: null,
            codigoVerificacionExpira: null,
            intentosVerificacion: 0,
          });

          return usuario;
        },
      );

    if (!usuarioVerificado) {
      throw new UnauthorizedException(
        ERROR_CODIGO_VERIFICACION,
      );
    }

    const { estadoAprobacion, rol } = usuarioVerificado;
    if (estadoAprobacion === 'PENDIENTE' && (rol === 'REFUGIO' || rol === 'VETERINARIA')) {
      void this.correoService.enviarSolicitudPendiente(usuarioVerificado);
    }

    return {
      mensaje: 'Correo verificado correctamente.',
      estadoAprobacion,
    };
  }

  // INICIO DE SESIÓN TRADICIONAL
  async login(datos: LoginDto, respuesta: Response) {
    const correo = datos.correo.trim().toLowerCase();

    const usuario =
      await this.usuariosRepository.findOneBy({ correo });

    if (
      !usuario ||
      !usuario.passwordHash ||
      !(await bcrypt.compare(
        datos.password,
        usuario.passwordHash,
      ))
    ) {
      throw new UnauthorizedException(
        'Correo o contraseña incorrectos.',
      );
    }

    if (!usuario.correoVerificado) {
      throw new ForbiddenException(
        'Debes verificar tu correo primero.',
      );
    }

    this.comprobarAcceso(usuario.estadoAprobacion);

    const payload = {
      sub: usuario.id,
      correo: usuario.correo,
      rol: usuario.rol,
    };

    // JWT válido durante 24 horas.
    const accessToken = await this.jwtService.signAsync(
      payload,
      {
        expiresIn: '1d',
      },
    );

    this.establecerCookieSesion(respuesta, accessToken);

    return {
      mensaje: 'Inicio de sesión exitoso.',
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
      },
    };
  }

  // SOLICITAR RECUPERACIÓN DE CONTRASEÑA
  async solicitarRecuperacion(
    correoIngresado: string,
  ): Promise<{ mensaje: string }> {
    const correo = correoIngresado.trim().toLowerCase();

    const mensaje =
      'Si el correo está registrado y verificado, recibirás instrucciones para recuperar tu contraseña.';

    // Obtener la fecha actual según la zona horaria de Colombia.
    const partesFecha = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());

    const obtenerParte = (tipo: string) =>
      partesFecha.find((parte) => parte.type === tipo)?.value ??
      '';

    const fechaHoy =
      `${obtenerParte('year')}-${obtenerParte('month')}-${obtenerParte('day')}`;

    // Evitar superar el límite con solicitudes simultáneas.
    const resultado =
      await this.usuariosRepository.manager.transaction(
        async (manager) => {
          const repositorio = manager.getRepository(Usuario);

          const usuario = await repositorio.findOne({
            where: { correo },
            lock: { mode: 'pessimistic_write' },
          });

          if (!usuario || !usuario.correoVerificado) {
            return null;
          }

          // Reiniciar el contador cuando cambia el día.
          if (
            usuario.fechaSolicitudesRecuperacion !== fechaHoy
          ) {
            usuario.solicitudesRecuperacion = 0;
            usuario.fechaSolicitudesRecuperacion = fechaHoy;
          }

          // Máximo tres solicitudes por día.
          if (usuario.solicitudesRecuperacion >= 3) {
            return null;
          }

          const codigo = this.nuevoCodigo(
            correo,
            'recuperar',
            usuario.codigoRecuperacionHash,
          );

          usuario.solicitudesRecuperacion += 1;
          usuario.codigoRecuperacionHash = codigo.hash;

          usuario.codigoRecuperacionExpira = new Date(
            Date.now() + 5 * 60 * 1000,
          );

          usuario.intentosRecuperacion = 0;

          // El bloqueo anterior de 30 minutos deja de controlar el límite.
          usuario.bloqueoRecuperacionHasta = null;

          await repositorio.save(usuario);

          return codigo.valor;
        },
      );

    if (resultado) {
      void this.correoService
        .enviarCodigoRecuperacion(correo, resultado)
        .catch(() => {
          this.logger.warn(
            'No se pudo entregar un código de recuperación.',
          );
        });
    }

    return { mensaje };
  }

  // VALIDAR CÓDIGO Y CAMBIAR CONTRASEÑA
  async restablecerContrasena(
    datos: RestablecerContrasenaDto,
  ): Promise<{ mensaje: string }> {
    const correo = datos.correo.trim().toLowerCase();

    const actualizado =
      await this.usuariosRepository.manager.transaction(
        async (manager) => {
          const usuario = await manager.findOne(Usuario, {
            where: { correo },
            lock: { mode: 'pessimistic_write' },
          });

          if (
            !usuario ||
            !usuario.correoVerificado ||
            !usuario.codigoRecuperacionHash ||
            !usuario.codigoRecuperacionExpira ||
            usuario.codigoRecuperacionExpira.getTime() <=
              Date.now() ||
            usuario.intentosRecuperacion >= 3
          ) {
            return false;
          }

          const esperado = Buffer.from(
            usuario.codigoRecuperacionHash,
          );

          const recibido = Buffer.from(
            this.hashCodigo(
              correo,
              datos.codigo,
              'recuperar',
              usuario.codigoRecuperacionHash,
            ),
          );

          if (
            esperado.length !== recibido.length ||
            !timingSafeEqual(esperado, recibido)
          ) {
            await manager.update(Usuario, usuario.id, {
              intentosRecuperacion:
                usuario.intentosRecuperacion + 1,
            });

            return false;
          }

          await manager.update(Usuario, usuario.id, {
            passwordHash: await bcrypt.hash(
              datos.nuevaContrasena,
              12,
            ),
            codigoRecuperacionHash: null,
            codigoRecuperacionExpira: null,
            intentosRecuperacion: 0,
          });

          return true;
        },
      );

    if (!actualizado) {
      throw new UnauthorizedException(
        ERROR_CODIGO_RECUPERACION,
      );
    }

    return {
      mensaje: 'Tu contraseña fue restablecida correctamente.',
    };
  }

  // ELIMINAR USUARIO
  async eliminar(id: number): Promise<void> {
    await this.usuariosRepository.delete(id);
  }

  // INICIO DE SESIÓN CON GOOGLE
  async iniciarSesionGoogle(
    datos: {
      googleId: string;
      nombre: string;
      correo: string;
    },
    respuesta: Response,
  ) {
    const correo = datos.correo.trim().toLowerCase();

    let usuario = await this.usuariosRepository.findOneBy({
      googleId: datos.googleId,
    });

    if (!usuario) {
      usuario = await this.usuariosRepository.findOneBy({
        correo,
      });
    }

    // Crear una cuenta ciudadana verificada por Google.
    if (!usuario) {
      usuario = this.usuariosRepository.create({
        nombre: datos.nombre.trim().slice(0, 100),
        correo,
        googleId: datos.googleId,
        passwordHash: null,
        rol: 'CIUDADANO',
        estadoAprobacion: 'APROBADO',
        correoVerificado: true,
        codigoVerificacionHash: null,
        codigoVerificacionExpira: null,
        intentosVerificacion: 0,
      });

      usuario = await this.usuariosRepository.save(usuario);
    } else {
      // Evitar vincular una cuenta de Google diferente.
      if (
        usuario.googleId &&
        usuario.googleId !== datos.googleId
      ) {
        throw new ConflictException(
          'Este correo ya está vinculado a otra cuenta de Google.',
        );
      }

      // No permitir que Google active una cuenta local
      // cuyo correo todavía no ha sido verificado.
      if (!usuario.googleId && !usuario.correoVerificado) {
        throw new ForbiddenException(
          'Primero debes verificar el correo de tu cuenta existente.',
        );
      }

      if (!usuario.googleId) {
        this.comprobarAcceso(usuario.estadoAprobacion);

        await this.usuariosRepository.update(usuario.id, {
          googleId: datos.googleId,
        });
      }
    }

    this.comprobarAcceso(usuario.estadoAprobacion);

    // JWT de Google válido durante 24 horas.
    const accessToken = await this.jwtService.signAsync(
      {
        sub: usuario.id,
        correo: usuario.correo,
        rol: usuario.rol,
      },
      {
        expiresIn: '1d',
      },
    );

    this.establecerCookieSesion(respuesta, accessToken);

    return {
      mensaje: 'Inicio de sesión con Google exitoso.',
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
      },
    };
  }
}
