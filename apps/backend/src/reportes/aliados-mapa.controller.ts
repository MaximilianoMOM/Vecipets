import { publicacionVigente } from './vigencia-publicacion';
import { turboActivo } from '../notificaciones/activacion-turbo';
import { BadRequestException, Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, MoreThan, Repository } from 'typeorm';
import { Jornada } from '../jornadas/jornada.entity';
import { IsNull, Not } from 'typeorm';
import { EstadoAprobacionReporte, EstadoReporte, Reporte } from './reporte.entity';
import { AliadoMapa } from './aliado-mapa.entity';
import { Sede } from '../sedes/sede.entity';
import { sedePublica } from '../sedes/sede-publica';

const sedeEnMapa = {
  ...sedePublica,
  latitud: Between(-90, 90),
  longitud: Between(-180, 180),
};

function marcadorSede(sede: Sede) {
  const tipo: AliadoMapa['tipo'] = sede.tipo === 'REFUGIO' ? 'refugio' : 'veterinaria';
  return {
    id: `sede-${sede.id}`,
    tipo,
    nombre: sede.nombre,
    direccion: sede.direccion,
    municipio: '',
    latitud: sede.latitud,
    longitud: sede.longitud,
    contacto: sede.telefono,
    horarios: sede.horario,
    servicios: sede.servicios.join(', '),
    descripcion: null,
    publicado: true,
  };
}

function claveEstablecimiento({ tipo, nombre, direccion }: Pick<AliadoMapa, 'tipo' | 'nombre' | 'direccion'>) {
  return JSON.stringify([tipo, nombre, direccion].map((texto) => texto.trim().replace(/\s+/g, ' ').normalize().toLowerCase()));
}

@Controller('mapa')
export class AliadosMapaController {
  constructor(
    @InjectRepository(AliadoMapa) private readonly aliados: Repository<AliadoMapa>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  @Get('reportes')
  async reportes() {
    const rows = await this.dataSource.getRepository(Reporte).find({
      where: { estado: EstadoReporte.PUBLICO, estadoAprobacion: EstadoAprobacionReporte.APROBADO, latitud: Not(IsNull()), longitud: Not(IsNull()), publicadoEn: publicacionVigente() },
      select: {
        id: true, nombre: true, especie: true, tipo: true, latitud: true, longitud: true,
        barrioSector: true, ciudad: true, imagenUrl: true, fechaEvento: true,
        esTurbo: true, turboVenceEn: true,
      },
      order: { creadoEn: 'DESC', id: 'DESC' },
    });
    return rows.map(({ turboVenceEn, ...row }) => ({
      ...row,
      esTurbo: turboActivo({ ...row, turboVenceEn, estado: EstadoReporte.PUBLICO, estadoAprobacion: EstadoAprobacionReporte.APROBADO }),
      latitud: Number(Number(row.latitud).toFixed(3)),
      longitud: Number(Number(row.longitud).toFixed(3)),
    }));
  }

  @Get('aliados')
  async listar() {
    const [aliados, sedes] = await Promise.all([
      this.aliados.findBy({ publicado: true }),
      this.dataSource.getRepository(Sede).findBy(sedeEnMapa),
    ]);
    const marcadores = sedes.map(marcadorSede);
    const establecimientos = new Set(marcadores.map(claveEstablecimiento));
    return [...aliados.filter((aliado) => !establecimientos.has(claveEstablecimiento(aliado))), ...marcadores];
  }

  @Get('aliados/:id')
  async detalle(@Param('id') referencia: string) {
    if (!/^(?:sede-)?\d+$/.test(referencia)) throw new BadRequestException('Identificador de aliado no válido.');
    const esSede = referencia.startsWith('sede-');
    const id = Number(esSede ? referencia.slice(5) : referencia);
    if (!Number.isSafeInteger(id) || id > 2147483647) throw new NotFoundException('Aliado no disponible.');
    const sede = esSede ? await this.dataSource.getRepository(Sede).findOneBy({ ...sedeEnMapa, id }) : null;
    const aliado = esSede ? (sede && marcadorSede(sede)) : await this.aliados.findOneBy({ id, publicado: true });
    if (!aliado) throw new NotFoundException('Aliado no disponible.');
    const jornadas = aliado.tipo === 'veterinaria'
      ? await this.dataSource.getRepository(Jornada).find({
          select: { id: true, titulo: true, fechaTexto: true, horaTexto: true },
          where: {
            activa: true, veterinaria: aliado.nombre, direccion: aliado.direccion,
            fechaFin: MoreThan(new Date()), cuposDisponibles: MoreThan(0),
          },
          order: { fechaInicio: 'ASC' },
        })
      : [];
    return { ...aliado, jornadas };
  }
}
