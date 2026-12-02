
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { UsuariosService } from './usuarios.service';
import { Usuario } from './usuario.entity';
import { CorreoService } from './correo.service';

const enviarSmtp = vi.fn();

function crearCorreoConSmtpSimulado(): CorreoService {
  const correo = new CorreoService(new ConfigService({
    MAIL_ADMIN: 'admin@example.test', MAIL_FROM: 'vecipets@example.test',
  }));
  const transporte = correo as unknown as {
    crearTransporteDeVerificacion(): { sendMail: typeof enviarSmtp };
  };
  vi.spyOn(transporte, 'crearTransporteDeVerificacion').mockReturnValue({ sendMail: enviarSmtp });
  return correo;
}

describe('UsuariosService', () => {
  let service: UsuariosService;
  const correo = {
    enviarCodigo: vi.fn(),
    enviarSolicitudPendiente: vi.fn(),
    enviarDecisionSolicitud: vi.fn(),
  };
  const usuarios = {
    createQueryBuilder: vi.fn(),
    update: vi.fn(),
    findOneBy: vi.fn(),
    manager: {
      transaction: (operacion: (manager: unknown) => unknown) => operacion({
        findOne: usuarios.findOneBy,
        findOneBy: (_entidad: typeof Usuario, criterios: unknown) => usuarios.findOneBy(criterios),
        update: (_entidad: typeof Usuario, criterios: unknown, cambios: unknown) => usuarios.update(criterios, cambios),
      }),
    },
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    correo.enviarCodigo.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsuariosService,
        {
          provide: getRepositoryToken(Usuario),
          useValue: usuarios,
        },
        {
          provide: CorreoService,
          useValue: correo,
        },
        {
          provide: JwtService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<UsuariosService>(UsuariosService);
  });

  afterEach(() => vi.unstubAllEnvs());

  it('debe estar definido', () => {
    expect(service).toBeDefined();
  });

  it.each(['APROBADO', 'RECHAZADO'] as const)('notifica una sola vez el estado %s', async (estado) => {
    usuarios.update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });
    const aliado = { id: 8, rol: 'REFUGIO', correo: 'aliado@example.test', estadoAprobacion: estado };
    usuarios.findOneBy.mockResolvedValue(aliado);
    await expect(service.moderarAliado(8, estado)).resolves.toMatchObject({ estadoAprobacion: estado });
    await expect(service.moderarAliado(8, estado)).resolves.toMatchObject({ estadoAprobacion: estado });
    expect(usuarios.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 8, estadoAprobacion: 'PENDIENTE' }),
      { estadoAprobacion: estado },
    );
    expect(correo.enviarDecisionSolicitud).toHaveBeenCalledExactlyOnceWith(aliado, estado);
  });

  it('solo toma decisiones sobre solicitudes pendientes de aliados', async () => {
    usuarios.update.mockResolvedValue({ affected: 0 });
    usuarios.findOneBy.mockResolvedValue({ id: 9, rol: 'CIUDADANO', estadoAprobacion: 'APROBADO' });
    await expect(service.moderarAliado(9, 'RECHAZADO')).rejects.toThrow('La cuenta no corresponde a un aliado.');
    expect(correo.enviarDecisionSolicitud).not.toHaveBeenCalled();
  });

  it.each([
    ['REFUGIO', 'PENDIENTE'],
    ['VETERINARIA', 'PENDIENTE'],
    ['CIUDADANO', 'APROBADO'],
    ['VETERINARIA', 'APROBADO'],
  ])('devuelve el estado de %s (%s) al validar su código', async (rol, estadoAprobacion) => {
    const codigo = '123456';
    usuarios.findOneBy.mockResolvedValue({
      id: 8,
      rol,
      estadoAprobacion,
      correoVerificado: false,
      codigoVerificacionHash: createHash('sha256').update(codigo).digest('hex'),
      codigoVerificacionExpira: new Date(Date.now() + 60_000),
      intentosVerificacion: 0,
    });

    await expect(service.verificarCorreo('cuenta@example.test', codigo)).resolves.toEqual({
      mensaje: 'Correo verificado correctamente.',
      estadoAprobacion,
    });
    expect(usuarios.update).toHaveBeenCalledWith(8, {
      correoVerificado: true,
      codigoVerificacionHash: null,
      codigoVerificacionExpira: null,
      intentosVerificacion: 0,
    });
    expect(correo.enviarSolicitudPendiente).toHaveBeenCalledTimes(estadoAprobacion === 'PENDIENTE' ? 1 : 0);
  });

  it('envía solo el código al registrar un aliado pendiente', async () => {
    vi.stubEnv('JWT_SECRET', 'secreto-local-de-prueba');
    const consulta = {
      insert: vi.fn().mockReturnThis(),
      into: vi.fn().mockReturnThis(),
      values: vi.fn().mockReturnThis(),
      orIgnore: vi.fn().mockReturnThis(),
      returning: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({ raw: [{ id: 8 }] }),
    };
    usuarios.createQueryBuilder.mockReturnValue(consulta);
    await service.crear({
      nombre: 'Encargada', correo: 'aliado@example.test', password: 'Ejemplo123!', rol: 'REFUGIO',
      establecimiento: { nombre: 'Refugio local', direccion: 'Calle 1', instagram: 'https://instagram.com/vecipets' },
    });
    expect(consulta.values).toHaveBeenCalledWith(expect.objectContaining({
      estadoAprobacion: 'PENDIENTE', correoVerificado: false,
      solicitudEstablecimiento: expect.objectContaining({ fechaRegistro: expect.any(String) }),
    }));
    expect(correo.enviarCodigo).toHaveBeenCalledOnce();
    expect(correo.enviarSolicitudPendiente).not.toHaveBeenCalled();
  });

  it('no notifica si el código es incorrecto', async () => {
    usuarios.findOneBy.mockResolvedValue({
      id: 8, rol: 'REFUGIO', estadoAprobacion: 'PENDIENTE', correoVerificado: false,
      codigoVerificacionHash: createHash('sha256').update('123456').digest('hex'),
      codigoVerificacionExpira: new Date(Date.now() + 60_000), intentosVerificacion: 0,
    });
    await expect(service.verificarCorreo('aliado@example.test', '654321')).rejects.toMatchObject({ status: 401 });
    expect(usuarios.update).toHaveBeenCalledWith(8, { intentosVerificacion: 1 });
    expect(correo.enviarSolicitudPendiente).not.toHaveBeenCalled();
  });

  it('rechaza un código cuando el correo ya fue verificado', async () => {
    usuarios.findOneBy.mockResolvedValue({ correoVerificado: true, estadoAprobacion: 'PENDIENTE' });

    await expect(service.verificarCorreo('cuenta@example.test', '123456')).rejects.toMatchObject({ status: 401 });
    expect(usuarios.update).not.toHaveBeenCalled();
    expect(correo.enviarSolicitudPendiente).not.toHaveBeenCalled();
  });

  it('dirige los tres mensajes a los destinatarios correctos mediante SMTP simulado', async () => {
    const correoReal = crearCorreoConSmtpSimulado();
    const aliado = Object.assign(new Usuario(), {
      rol: 'REFUGIO', correo: 'aliado@example.test', nombre: 'Encargada',
      solicitudEstablecimiento: { nombre: 'Refugio local', fechaRegistro: '2026-11-30T16:00:00Z' },
    });

    await correoReal.enviarSolicitudPendiente(aliado);
    await correoReal.enviarDecisionSolicitud(aliado, 'APROBADO');
    await correoReal.enviarDecisionSolicitud(aliado, 'RECHAZADO');

    expect(enviarSmtp).toHaveBeenNthCalledWith(1, expect.objectContaining({
      to: 'admin@example.test', subject: 'Nueva solicitud pendiente de aprobación  VeciPets.',
      text: expect.stringContaining('Fecha de registro: 30 de noviembre de 2026'),
    }));
    expect(enviarSmtp).toHaveBeenNthCalledWith(2, expect.objectContaining({
      to: aliado.correo, subject: '¡Tu cuenta en VeciPets ha sido aprobada!',
    }));
    expect(enviarSmtp).toHaveBeenNthCalledWith(3, expect.objectContaining({
      to: aliado.correo, subject: 'Estado de tu solicitud de registro en VeciPets.',
      text: expect.stringContaining('Tu cuenta no ha sido activada.'),
    }));
  });

  it('conserva el rechazo guardado cuando falla SMTP', async () => {
    const correoReal = crearCorreoConSmtpSimulado();
    enviarSmtp.mockRejectedValueOnce({ code: 'ECONNECTION' });
    const envio = vi.spyOn(correoReal, 'enviarDecisionSolicitud');
    correo.enviarDecisionSolicitud.mockImplementation(envio.bind(correoReal));
    usuarios.update.mockResolvedValue({ affected: 1 });
    usuarios.findOneBy.mockResolvedValue({ id: 8, nombre: 'Refugio local', correo: 'aliado@example.test' });

    await expect(service.moderarAliado(8, 'RECHAZADO')).resolves.toEqual({ id: 8, estadoAprobacion: 'RECHAZADO' });
    await expect(envio.mock.results[0].value).resolves.toBeUndefined();
    expect(enviarSmtp).toHaveBeenCalledOnce();
    expect(usuarios.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 8 }), { estadoAprobacion: 'RECHAZADO' });
  });
});
