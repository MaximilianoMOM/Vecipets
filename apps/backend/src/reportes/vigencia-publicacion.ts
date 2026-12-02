import { Raw } from 'typeorm';

export const DURACION_TURBO_MS = 7 * 24 * 60 * 60 * 1000;

export function finPublicacionSql(columna: string) {
  return `(((${columna} AT TIME ZONE 'America/Bogota') + INTERVAL '3 months') AT TIME ZONE 'America/Bogota')`;
}

export function publicacionVigenteSql(columna: string) {
  return `(${columna} IS NULL OR ${finPublicacionSql(columna)} > CURRENT_TIMESTAMP)`;
}

export const publicacionVigente = () => Raw(publicacionVigenteSql);

export function finPublicacion(publicadoEn: Date) {
  // Colombia usa UTC-05:00. Se ajusta al ?ltimo d?a del mes cuando corresponde.
  const offset = 5 * 60 * 60 * 1000;
  const fecha = new Date(publicadoEn.getTime() - offset);
  const dia = fecha.getUTCDate();
  fecha.setUTCDate(1);
  fecha.setUTCMonth(fecha.getUTCMonth() + 3);
  const ultimo = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, 0)).getUTCDate();
  fecha.setUTCDate(Math.min(dia, ultimo));
  return new Date(fecha.getTime() + offset);
}
