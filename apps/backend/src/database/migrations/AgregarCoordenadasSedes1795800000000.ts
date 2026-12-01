import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AgregarCoordenadasSedes1795800000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE sedes
        ADD COLUMN latitud double precision,
        ADD COLUMN longitud double precision,
        ADD CONSTRAINT sedes_coordenadas_validas CHECK (
          (latitud IS NULL AND longitud IS NULL)
          OR (latitud IS NOT NULL AND longitud IS NOT NULL
            AND latitud BETWEEN -90 AND 90 AND longitud BETWEEN -180 AND 180)
        );
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE sedes DROP CONSTRAINT sedes_coordenadas_validas,
        DROP COLUMN latitud, DROP COLUMN longitud;
    `);
  }
}
