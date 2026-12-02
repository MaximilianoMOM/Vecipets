import { MigrationInterface, QueryRunner } from 'typeorm';

export class CrearActivacionesTurbo1795710000000 implements MigrationInterface {
  name = 'CrearActivacionesTurbo1795710000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE activaciones_turbo (
        pago_id integer PRIMARY KEY REFERENCES pagos(id),
        reporte_id integer NOT NULL REFERENCES reportes(id),
        publicada_en timestamptz NOT NULL,
        contenido jsonb NOT NULL
      );
      CREATE INDEX idx_activaciones_turbo_reporte
        ON activaciones_turbo (reporte_id, publicada_en DESC);
      CREATE TABLE notificaciones_turbo (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        pago_id integer NOT NULL REFERENCES activaciones_turbo(pago_id),
        usuario_id integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        tipo text NOT NULL CHECK (tipo IN ('COMUNIDAD', 'CONFIRMACION')),
        creada_en timestamptz NOT NULL DEFAULT now(),
        leida_en timestamptz,
        UNIQUE (pago_id, usuario_id, tipo)
      );
      CREATE INDEX idx_notificaciones_turbo_bandeja
        ON notificaciones_turbo (usuario_id, creada_en DESC, id DESC);
      CREATE INDEX idx_notificaciones_turbo_no_leidas
        ON notificaciones_turbo (usuario_id) WHERE leida_en IS NULL;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE notificaciones_turbo');
    await runner.query('DROP TABLE activaciones_turbo');
  }
}
