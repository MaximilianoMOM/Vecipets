import { MigrationInterface, QueryRunner } from 'typeorm';

export class AgregarLimitesVerificacion1795710700000 implements MigrationInterface {
  name = 'AgregarLimitesVerificacion1795710700000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE usuarios
        ADD COLUMN verificacion_ultimo_envio timestamptz,
        ADD COLUMN verificacion_reenvios_diarios integer NOT NULL DEFAULT 0,
        ADD CONSTRAINT usuarios_verificacion_reenvios_rango
          CHECK (verificacion_reenvios_diarios BETWEEN 0 AND 5)
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE usuarios
        DROP CONSTRAINT usuarios_verificacion_reenvios_rango,
        DROP COLUMN verificacion_reenvios_diarios,
        DROP COLUMN verificacion_ultimo_envio
    `);
  }
}
