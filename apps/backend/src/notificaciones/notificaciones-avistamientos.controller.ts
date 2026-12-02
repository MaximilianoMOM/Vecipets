import { Controller, Get, NotFoundException, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { publicacionVigenteSql } from '../reportes/vigencia-publicacion';
import { Roles } from '../usuarios/decorators/roles.decorator';
import { UsuarioAutenticado } from '../usuarios/decorators/usuario-autenticado.decorator';

const visibleParaTutor = `
  r.usuario_id = $1 AND a.usuario_id <> $1 AND a.visible
  AND r.estado = 'PUBLICO' AND r.estado_aprobacion = 'APROBADO'
  AND ${publicacionVigenteSql('r.publicado_en')}
`;

@Controller('notificaciones/avistamientos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CIUDADANO')
export class NotificacionesAvistamientosController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  async listar(@UsuarioAutenticado() usuario: { sub: number }) {
    const [datos, [conteo]] = await Promise.all([
      this.db.query(`
        SELECT a.id::text, a.id AS "avistamientoId", r.id AS "reporteId",
          a.creado_en AS "creadaEn", a.aviso_leido_en AS "leidaEn",
          json_build_object('nombre', r.nombre, 'barrioSector', a.barrio_sector) AS contenido
        FROM avistamientos a JOIN reportes r ON r.id = a.reporte_id
        WHERE ${visibleParaTutor}
        ORDER BY a.creado_en DESC, a.id DESC LIMIT 25
      `, [usuario.sub]),
      this.db.query(`
        SELECT count(*)::int AS total
        FROM avistamientos a JOIN reportes r ON r.id = a.reporte_id
        WHERE ${visibleParaTutor} AND a.aviso_leido_en IS NULL
      `, [usuario.sub]),
    ]);
    return { datos, noLeidas: conteo.total };
  }

  @Patch('leidas')
  async leerTodas(@UsuarioAutenticado() usuario: { sub: number }) {
    await this.db.query(`
      UPDATE avistamientos a SET aviso_leido_en = now()
      FROM reportes r WHERE r.id = a.reporte_id AND ${visibleParaTutor}
        AND a.aviso_leido_en IS NULL
    `, [usuario.sub]);
    return { ok: true };
  }

  @Patch(':id/leida')
  async leer(@UsuarioAutenticado() usuario: { sub: number }, @Param('id', ParseIntPipe) id: number) {
    if (id < 1 || id > 2147483647) throw new NotFoundException();
    const filas = await this.db.query(`
      WITH leida AS (
        UPDATE avistamientos a SET aviso_leido_en = COALESCE(a.aviso_leido_en, now())
        FROM reportes r WHERE r.id = a.reporte_id AND ${visibleParaTutor} AND a.id = $2
        RETURNING a.id
      ) SELECT id FROM leida
    `, [usuario.sub, id]);
    if (!filas.length) throw new NotFoundException();
    return { ok: true };
  }
}
