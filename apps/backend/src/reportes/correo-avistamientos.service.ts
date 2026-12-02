import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CorreoService } from '../usuarios/correo.service';
import { publicacionVigenteSql } from './vigencia-publicacion';

type CorreoPendiente = {
  id: number;
  intentos: number;
  correo: string;
  nombre: string;
  barrioSector: string;
  fecha: Date;
  reporteId: number;
};

@Injectable()
export class CorreoAvistamientosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CorreoAvistamientosService.name);
  private timer?: NodeJS.Timeout;
  private enCurso = false;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly correo: CorreoService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.procesar(), 15000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async procesar() {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      for (let i = 0; i < 10; i++) {
        const [pendiente] = await this.db.query<CorreoPendiente[]>(`
          WITH siguiente AS (
            SELECT a.id, u.correo, r.nombre, r.id AS reporte_id
            FROM avistamientos a
            JOIN reportes r ON r.id = a.reporte_id
            JOIN usuarios u ON u.id = r.usuario_id
            WHERE a.visible AND a.correo_proximo_en <= now()
              AND a.usuario_id <> u.id AND u.correo_verificado
              AND r.estado = 'PUBLICO' AND r.estado_aprobacion = 'APROBADO'
              AND ${publicacionVigenteSql('r.publicado_en')}
            ORDER BY a.correo_proximo_en, a.id
            LIMIT 1 FOR UPDATE OF a SKIP LOCKED
          ), reclamada AS (
            UPDATE avistamientos a
            SET correo_intentos = a.correo_intentos + 1,
                correo_proximo_en = now() + least(3600, 120 * power(2, least(a.correo_intentos, 6))) * interval '1 second'
            FROM siguiente s WHERE a.id = s.id
            RETURNING a.id, a.correo_intentos AS intentos, s.correo, s.nombre,
              a.barrio_sector AS "barrioSector", a.fecha_avistamiento AS fecha, s.reporte_id AS "reporteId"
          )
          SELECT * FROM reclamada
        `);
        if (!pendiente) break;
        if (await this.correo.enviarAvisoAvistamiento(pendiente)) {
          await this.db.query(
            'UPDATE avistamientos SET correo_proximo_en = NULL WHERE id = $1 AND correo_intentos = $2',
            [pendiente.id, pendiente.intentos],
          );
        }
      }
    } catch {
      this.logger.warn('No se pudo procesar el env?o de avisos de avistamientos. Se reintentar?.');
    } finally {
      this.enCurso = false;
    }
  }
}
