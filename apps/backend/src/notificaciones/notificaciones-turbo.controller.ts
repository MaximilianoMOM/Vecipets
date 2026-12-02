import { Controller, Get, NotFoundException, Param, Patch, UseGuards } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../usuarios/decorators/roles.decorator';
import { UsuarioAutenticado } from '../usuarios/decorators/usuario-autenticado.decorator';
import { publicacionVigenteSql } from '../reportes/vigencia-publicacion';
import { vigenciaTurboSql } from './activacion-turbo';

@Controller('notificaciones/turbo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CIUDADANO')
export class NotificacionesTurboController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  async listar(@UsuarioAutenticado() usuario: { sub: number }) {
    const id = usuario.sub;
    const [datos, [conteo]] = await Promise.all([
      this.dataSource.query(`
        SELECT n.id::text, n.tipo, n.creada_en AS "creadaEn", n.leida_en AS "leidaEn",
          CASE WHEN reporte.estado = 'PUBLICO' AND reporte.estado_aprobacion = 'APROBADO' AND ${publicacionVigenteSql('reporte.publicado_en')}
            OR n.tipo = 'CONFIRMACION' THEN reporte.id END AS "reporteId",
          CASE WHEN reporte.estado IN ('PUBLICO', 'RESUELTO') AND reporte.estado_aprobacion = 'APROBADO' AND ${publicacionVigenteSql('reporte.publicado_en')}
            OR n.tipo = 'CONFIRMACION' THEN a.contenido - ARRAY['notificacionAdminLeida', 'revisionAdminTurbo'] END AS contenido,
          CASE WHEN reporte.estado = 'RESUELTO' THEN 'ENCONTRADA'
            WHEN ${vigenciaTurboSql} AND a.publicada_en = reporte.turbo_activada_en THEN 'ACTIVA'
            WHEN reporte.estado = 'PUBLICO' AND reporte.estado_aprobacion = 'APROBADO' AND ${publicacionVigenteSql('reporte.publicado_en')} THEN 'FINALIZADA'
            ELSE 'RETIRADA' END AS estado
        FROM notificaciones_turbo n
        JOIN activaciones_turbo a ON a.pago_id = n.pago_id
        JOIN reportes reporte ON reporte.id = a.reporte_id
        WHERE n.usuario_id = $1
        ORDER BY n.creada_en DESC, n.id DESC LIMIT 25`, [id]),
      this.dataSource.query('SELECT count(*)::int AS total FROM notificaciones_turbo WHERE usuario_id = $1 AND leida_en IS NULL', [id]),
    ]);
    return { datos, noLeidas: conteo.total };
  }

  @Patch('leidas')
  async leerTodas(@UsuarioAutenticado() usuario: { sub: number }) {
    await this.dataSource.query('UPDATE notificaciones_turbo SET leida_en = now() WHERE usuario_id = $1 AND leida_en IS NULL', [usuario.sub]);
    return { ok: true };
  }

  @Patch(':id/leida')
  async leer(@UsuarioAutenticado() usuario: { sub: number }, @Param('id') id: string) {
    if (!/^\d{1,19}$/.test(id) || BigInt(id) > 9223372036854775807n) throw new NotFoundException();
    const filas = await this.dataSource.query(
      'WITH actualizada AS (UPDATE notificaciones_turbo SET leida_en = COALESCE(leida_en, now()) WHERE id = $1 AND usuario_id = $2 RETURNING id) SELECT id FROM actualizada',
      [id, usuario.sub],
    );
    if (!filas.length) throw new NotFoundException();
    return { ok: true };
  }
}
