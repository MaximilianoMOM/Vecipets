
import 'dotenv/config';

import { DataSource } from 'typeorm';
import { extname, join } from 'node:path';

import { Pago } from '../pagos/pago.entity';
import { IntentoPago } from '../pagos/intento-pago.entity';
import { AliadoMapa } from '../reportes/aliado-mapa.entity';
import { Avistamiento } from '../reportes/avistamiento.entity';
import { Reporte } from '../reportes/reporte.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { Jornada } from '../jornadas/jornada.entity';
import { ReservaJornada } from '../jornadas/reserva-jornada.entity';
import { Sede } from '../sedes/sede.entity';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('No se ha configurado DATABASE_URL');
}

const isProduction = process.env.NODE_ENV === 'production';

const AppDataSource = new DataSource({
  type: 'postgres',
  url: databaseUrl,

  entities: [
    Pago,
    IntentoPago,
    Reporte,
    Avistamiento,
    AliadoMapa,
    Usuario,
    Jornada,
    ReservaJornada,
    Sede,
  ],

  migrations: [join(__dirname, 'migrations', '*' + extname(__filename))],

  synchronize: false,

  ssl: isProduction
    ? { rejectUnauthorized: false }
    : false,
});

export default AppDataSource;
