import { MigrationInterface, QueryRunner } from 'typeorm';

export class VigenciaYModeracionTurbo1795870000000 implements MigrationInterface {
  name = 'VigenciaYModeracionTurbo1795870000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE reportes ADD COLUMN publicado_en timestamptz;
      ALTER TABLE pagos ADD COLUMN moderacion_turbo varchar(20),
        ADD CONSTRAINT pagos_moderacion_turbo_valida CHECK (
          moderacion_turbo IS NULL OR (
            concepto = 'ALERTA_TURBO' AND moderacion_turbo IN ('PENDIENTE', 'APROBADO', 'RECHAZADO')
          )
        );
      CREATE INDEX idx_reportes_publicacion_vigente ON reportes (publicado_en)
        WHERE estado = 'PUBLICO' AND publicado_en IS NOT NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE reportes, pagos IN ACCESS EXCLUSIVE MODE;
      DO $rollback_guard$
      BEGIN
        IF EXISTS (SELECT 1 FROM reportes WHERE publicado_en IS NOT NULL)
          OR EXISTS (SELECT 1 FROM pagos WHERE moderacion_turbo IS NOT NULL) THEN
          RAISE EXCEPTION 'La reversión eliminaría fechas de publicación o decisiones Turbo. Conserva el esquema y revierte la aplicación.';
        END IF;
      END;
      $rollback_guard$;
      DROP INDEX idx_reportes_publicacion_vigente;
      ALTER TABLE pagos DROP CONSTRAINT pagos_moderacion_turbo_valida, DROP COLUMN moderacion_turbo;
      ALTER TABLE reportes DROP COLUMN publicado_en;
    `);
  }
}
