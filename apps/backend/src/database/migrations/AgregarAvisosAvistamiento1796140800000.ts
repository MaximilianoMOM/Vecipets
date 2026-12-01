import { MigrationInterface, QueryRunner } from 'typeorm';

export class AgregarAvisosAvistamiento1796140800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE avistamientos
        ADD COLUMN aviso_leido_en timestamptz,
        ADD COLUMN correo_proximo_en timestamptz,
        ADD COLUMN correo_intentos integer NOT NULL DEFAULT 0;
      UPDATE avistamientos SET aviso_leido_en = CURRENT_TIMESTAMP;
      CREATE INDEX idx_avistamientos_correo_pendiente ON avistamientos (correo_proximo_en, id)
        WHERE correo_proximo_en IS NOT NULL AND visible;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DROP INDEX idx_avistamientos_correo_pendiente;
      ALTER TABLE avistamientos DROP COLUMN aviso_leido_en,
        DROP COLUMN correo_proximo_en, DROP COLUMN correo_intentos;
    `);
  }
}
