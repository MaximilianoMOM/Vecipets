
import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Usuario } from './usuario.entity';

const fechaRegistroBogota = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'long',
  timeZone: 'America/Bogota',
});

@Injectable()
export class CorreoService {
  private readonly logger = new Logger(CorreoService.name);

  constructor(private readonly configService: ConfigService) {}

  private crearTransporteDeVerificacion() {
    return nodemailer.createTransport({
      host: this.configService.getOrThrow<string>('MAIL_HOST'),
      port: this.configService.getOrThrow<number>('MAIL_PORT'),
      secure: this.configService.getOrThrow<string>('MAIL_SECURE') === 'true',
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      auth: {
        user: this.configService.getOrThrow<string>('MAIL_USER'),
        pass: this.configService.getOrThrow<string>('MAIL_PASSWORD'),
      },
    });
  }

  async enviarCodigo(correo: string, codigo: string): Promise<void> {
    const transporter = this.crearTransporteDeVerificacion();

    try {
      await transporter.sendMail({
        from: this.configService.getOrThrow<string>('MAIL_FROM'),
        to: correo,
        subject: 'Código de verificación - VeciPets',
        text: `Tu código de verificación es: ${codigo}. Este código vence en 5 minutos.`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px;">
            <h2>🐾 VeciPets</h2>
            <p>Usa este código para verificar tu correo electrónico:</p>
            <h1 style="letter-spacing: 5px;">${codigo}</h1>
            <p>El código vence en 5 minutos.</p>
            <p>Si no solicitaste este código, puedes ignorar este mensaje.</p>
          </div>
        `,
      });
    } catch (error: unknown) {
      this.registrarErrorSmtp('verificación', error);
      throw new InternalServerErrorException(
        'No se pudo enviar el correo de verificación.',
      );
    }
  }

  async enviarCodigoRecuperacion(
    correo: string,
    codigo: string,
  ): Promise<void> {
    const transporter = nodemailer.createTransport({
      host: this.configService.getOrThrow<string>('MAIL_HOST'),
      port: this.configService.getOrThrow<number>('MAIL_PORT'),
      secure: this.configService.getOrThrow<string>('MAIL_SECURE') === 'true',
      auth: {
        user: this.configService.getOrThrow<string>('MAIL_USER'),
        pass: this.configService.getOrThrow<string>('MAIL_PASSWORD'),
      },
    });

    try {
      await transporter.sendMail({
        from: this.configService.getOrThrow<string>('MAIL_FROM'),
        to: correo,
        subject: 'Recuperación de contraseña - VeciPets',
        text: `Tu código para recuperar la contraseña es: ${codigo}. Vence en 5 minutos.`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px;">
            <h2>🐾 VeciPets</h2>
            <p>Recibimos una solicitud para recuperar tu contraseña.</p>
            <p>Tu código de recuperación es:</p>
            <h1 style="letter-spacing: 5px;">${codigo}</h1>
            <p>Este código vence en 5 minutos.</p>
            <p>Si no solicitaste este cambio, ignora este mensaje.</p>
          </div>
        `,
      });
    } catch (error: unknown) {
      this.registrarErrorSmtp('recuperación', error);
      throw new InternalServerErrorException(
        'No se pudo enviar el correo de recuperación.',
      );
    }
  }

  async enviarSolicitudPendiente(usuario: Usuario): Promise<void> {
    const destinatario = this.configService.get<string>('MAIL_ADMIN')?.trim();
    if (!destinatario) {
      this.logger.warn('MAIL_ADMIN no está configurado para las solicitudes pendientes.');
      return;
    }

    const fecha = new Date(usuario.solicitudEstablecimiento?.fechaRegistro ?? '');
    const nombre = usuario.solicitudEstablecimiento?.nombre ?? usuario.nombre;
    const tipo = usuario.rol === 'REFUGIO' ? 'Refugio' : 'Veterinaria o clínica veterinaria';
    await this.enviarNotificacionSolicitud(
      destinatario,
      'Nueva solicitud pendiente de aprobación  VeciPets.',
      [
        'Hola, administrador:',
        '',
        'Una nueva entidad ha completado su registro y verificado su correo electrónico en VeciPets.',
        '',
        'Datos de la solicitud:',
        `- Nombre de la entidad: ${nombre}`,
        `- Tipo de entidad: ${tipo}`,
        `- Correo electrónico registrado: ${usuario.correo}`,
        `- Fecha de registro: ${Number.isNaN(fecha.getTime()) ? 'No disponible' : fechaRegistroBogota.format(fecha)}`,
        '- Estado: Pendiente de aprobación.',
        '',
        'Ingresa al panel administrativo de VeciPets para revisar la solicitud.',
      ],
    );
  }

  async enviarDecisionSolicitud(usuario: Usuario, estado: 'APROBADO' | 'RECHAZADO'): Promise<void> {
    const nombre = usuario.solicitudEstablecimiento?.nombre ?? usuario.nombre;
    const aprobado = estado === 'APROBADO';
    await this.enviarNotificacionSolicitud(
      usuario.correo,
      aprobado
        ? '¡Tu cuenta en VeciPets ha sido aprobada!'
        : 'Estado de tu solicitud de registro en VeciPets.',
      [
        `Hola, ${nombre}:`,
        '',
        ...(aprobado
          ? [
              'Nos complace informarte que tu solicitud de registro ha sido aprobada por nuestro administrador.',
              '',
              'Tu cuenta ya se encuentra activa y puedes iniciar sesión para acceder a las funcionalidades correspondientes a tu tipo de usuario.',
              '',
              '¡Gracias por formar parte de nuestra comunidad y contribuir al bienestar animal!',
            ]
          : [
              'Te informamos que, después de revisar tu solicitud de registro, esta no ha sido aprobada.',
              '',
              'Tu cuenta no ha sido activada. Si tienes alguna duda, puedes comunicarte con nuestro equipo de soporte.',
            ]),
      ],
    );
  }

  private async enviarNotificacionSolicitud(to: string, subject: string, lineas: string[]): Promise<void> {
    const text = [...lineas, '', 'Atentamente,', 'Equipo VeciPets.'].join('\n');
    try {
      await this.crearTransporteDeVerificacion().sendMail({
        from: this.configService.getOrThrow<string>('MAIL_FROM'),
        to,
        subject,
        text,
      });
    } catch (error: unknown) {
      this.registrarErrorSmtp('solicitud de aliado', error);
    }
  }

  async enviarAvisoAvistamiento(aviso: {
    correo: string;
    nombre: string;
    barrioSector: string;
    fecha: Date;
    reporteId: number;
    id: number;
  }): Promise<boolean> {
    try {
      const base = this.configService.get<string>('FRONTEND_URL')?.trim()
        || this.configService.get<string>('GOOGLE_FRONTEND_URL')?.trim()
        || (this.configService.get('NODE_ENV') === 'production'
          ? 'https://vecipets-frontend.vercel.app' : 'http://localhost:3000');
      const enlace = new URL(`/reportes/${aviso.reporteId}#avistamiento-${aviso.id}`, base);
      const fecha = aviso.fecha.toLocaleString('es-CO', {
        timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short',
      });

      await this.crearTransporteDeVerificacion().sendMail({
        from: this.configService.getOrThrow<string>('MAIL_FROM'),
        to: aviso.correo,
        subject: `Nuevo avistamiento de ${aviso.nombre} - VeciPets`,
        text: `Alguien reportó un posible avistamiento de ${aviso.nombre} en ${aviso.barrioSector} el ${fecha}.\n\nVer avistamiento: ${enlace.href}`,
      });
      return true;
    } catch (error: unknown) {
      this.registrarErrorSmtp('avistamiento', error);
      return false;
    }
  }

  private registrarErrorSmtp(tipo: string, error: unknown): void {
    const detalles = error as { code?: unknown; responseCode?: unknown } | null;
    const codigo = detalles?.code;
    const estado = detalles?.responseCode;
    const codigoSeguro = typeof codigo === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(codigo)
      ? codigo
      : 'DESCONOCIDO';

    this.logger.error(
      `Falló el correo de ${tipo}. Código SMTP: ${codigoSeguro}. Estado: ${typeof estado === 'number' ? estado : 'sin respuesta'}.`,
    );
  }
}
