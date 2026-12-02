import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { finPublicacionSql } from './vigencia-publicacion';

@Injectable()
export class VencimientoReportesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VencimientoReportesService.name);
  private timer?: NodeJS.Timeout;
  private enCurso = false;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.cerrarVencidos(), 60000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async cerrarVencidos() {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      await this.dataSource.query(`
        UPDATE reportes SET estado = 'CERRADO', actualizado_en = CURRENT_TIMESTAMP
        WHERE estado = 'PUBLICO' AND publicado_en IS NOT NULL
          AND ${finPublicacionSql('publicado_en')} <= CURRENT_TIMESTAMP`);
    } catch {
      this.logger.warn('No se pudieron cerrar los reportes vencidos. Las consultas p?blicas siguen filtrando su vigencia.');
    } finally {
      this.enCurso = false;
    }
  }
}
