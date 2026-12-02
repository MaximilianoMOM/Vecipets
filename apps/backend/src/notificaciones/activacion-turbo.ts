import { EntityManager } from 'typeorm';
import { Reporte } from '../reportes/reporte.entity';

import { DURACION_TURBO_MS, finPublicacion, finPublicacionSql, publicacionVigenteSql } from '../reportes/vigencia-publicacion';

export function turboActivo(reporte: Pick<Reporte, 'tipo' | 'estado' | 'estadoAprobacion' | 'esTurbo' | 'turboVenceEn'> & Partial<Pick<Reporte, 'publicadoEn'>>, ahora = new Date()) {
  return reporte.tipo === 'PERDIDA' && reporte.estado === 'PUBLICO' &&
    reporte.estadoAprobacion === 'APROBADO' && reporte.esTurbo &&
    reporte.turboVenceEn !== null && reporte.turboVenceEn > ahora &&
    (reporte.publicadoEn == null || finPublicacion(reporte.publicadoEn) > ahora);
}

export const vigenciaTurboSql = `reporte.tipo = 'PERDIDA' AND reporte.estado = 'PUBLICO'
  AND reporte.estado_aprobacion = 'APROBADO' AND reporte.es_turbo
  AND reporte.turbo_vence_en > CURRENT_TIMESTAMP AND ${publicacionVigenteSql('reporte.publicado_en')}`;

// Invocar dentro de la transacción que confirma el pago o aprueba el reporte.
export async function activarTurbo(manager: EntityManager, reporteId: number, ahora = new Date(), pagoId?: number) {
  await manager.query('SELECT id FROM reportes WHERE id = $1 FOR UPDATE', [reporteId]);
  await manager.query(`
    UPDATE reportes r SET estado = 'PUBLICO', publicado_en = COALESCE(r.publicado_en, $2)
    WHERE r.id = $1 AND r.tipo = 'PERDIDA' AND r.enviado_revision
      AND r.estado = 'PENDIENTE' AND r.estado_aprobacion = 'APROBADO'
      AND EXISTS (
        SELECT 1 FROM pagos p WHERE p.reporte_id = r.id AND p.usuario_id = r.usuario_id
          AND p.concepto = 'ALERTA_TURBO' AND p.estado = 'APROBADO'
          AND p.monto_centavos = 1500000 AND p.moneda = 'COP'
          AND p.wompi_transaction_id IS NOT NULL AND p.moderacion_turbo IS NULL
          AND ($3::integer IS NULL OR p.id = $3)
      )`, [reporteId, ahora, pagoId ?? null]);
  const [candidato] = await manager.query(`
      SELECT p.id AS pago_id, r.id AS reporte_id,
        jsonb_build_object('nombre', r.nombre, 'imagenUrl', r.imagen_url,
          'barrioSector', r.barrio_sector, 'ciudad', r.ciudad) AS contenido
      FROM reportes r JOIN pagos p ON p.reporte_id = r.id AND p.usuario_id = r.usuario_id
      WHERE r.id = $1 AND r.tipo = 'PERDIDA' AND r.estado = 'PUBLICO'
        AND r.estado_aprobacion = 'APROBADO'
        AND NOT (r.es_turbo AND COALESCE(r.turbo_vence_en > $2, false))
        AND p.concepto = 'ALERTA_TURBO' AND p.estado = 'APROBADO'
        AND p.monto_centavos = 1500000 AND p.moneda = 'COP'
        AND p.wompi_transaction_id IS NOT NULL
        AND (p.moderacion_turbo IS NULL OR p.moderacion_turbo = 'APROBADO')
        AND ($3::integer IS NULL OR p.id = $3)
        AND (r.publicado_en IS NULL OR ${finPublicacionSql('r.publicado_en')} >= $2::timestamptz + interval '168 hours')
        AND (r.turbo_activada_en IS NULL OR p.creado_en > r.turbo_activada_en)
      ORDER BY p.id DESC LIMIT 1
  `, [reporteId, ahora, pagoId ?? null]);
  if (!candidato) return;

  const vigencia = new Date(ahora.getTime() + DURACION_TURBO_MS);
  await manager.query(`
    WITH activacion AS (
      INSERT INTO activaciones_turbo (pago_id, reporte_id, publicada_en, contenido)
      VALUES ($1, $4, $2, $5::jsonb)
      ON CONFLICT (pago_id) DO NOTHING
      RETURNING pago_id, reporte_id
    ), actualizado AS (
      UPDATE reportes r SET es_turbo = true, turbo_activada_en = $2, turbo_vence_en = $3
      FROM activacion a WHERE r.id = a.reporte_id
      RETURNING r.usuario_id, a.pago_id
    )
    INSERT INTO notificaciones_turbo (pago_id, usuario_id, tipo, creada_en)
    SELECT a.pago_id, u.id, CASE WHEN a.usuario_id = u.id THEN 'CONFIRMACION' ELSE 'COMUNIDAD' END, $2
    FROM actualizado a CROSS JOIN usuarios u
    WHERE u.id = a.usuario_id OR (u.rol = 'CIUDADANO' AND u.estado_aprobacion = 'APROBADO' AND u.correo_verificado)
    ON CONFLICT (pago_id, usuario_id, tipo) DO NOTHING
  `, [candidato.pago_id, ahora, vigencia, candidato.reporte_id, JSON.stringify(candidato.contenido)]);
}
