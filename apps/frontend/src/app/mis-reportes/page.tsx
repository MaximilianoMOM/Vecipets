'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { useListaPerfil } from '@/lib/use-lista-perfil';
import AccountLayout, { accountCard, accountPrimary, accountSecondary } from '../components/common/AccountLayout';

type ReportePropio = {
  id: number;
  nombre: string;
  barrioSector: string;
  estado: string;
  estadoAprobacion: string;
  enviadoRevision: boolean;
  alertaTurbo?: {
    estado: 'ACTIVA' | 'PENDIENTE' | 'FINALIZADA';
    activadaEn: string | null;
    venceEn: string | null;
    estadoPago: string | null;
    montoCentavos: number | null;
  } | null;
};

const estados: Record<string, string> = {
  PENDIENTE: 'Pendiente de revisión',
  PUBLICO: 'Publicado',
  RECHAZADO: 'Rechazado',
  RESUELTO: 'Resuelto',
  CERRADO: 'Cerrado',
};

export default function MisReportesPage() {
  const { user, loading } = useAuth();
  const ciudadano = user?.rol === 'CIUDADANO' ? user : null;
  const { datos, error, setResultado } = useListaPerfil<ReportePropio>('/reportes/mis-reportes', ciudadano?.id);
  const [ahora, setAhora] = useState(Date.now);
  const ciudadanoId = ciudadano?.id;
  useEffect(() => {
    if (!ciudadanoId) return;
    const solicitud = new AbortController();
    const timer = window.setInterval(async () => {
      setAhora(Date.now());
      try {
        const { data } = await apiClient.get<ReportePropio[]>('/reportes/mis-reportes', { signal: solicitud.signal });
        if (!solicitud.signal.aborted) setResultado({ ruta: '/reportes/mis-reportes', usuarioId: ciudadanoId, datos: data, error: false });
      } catch {
        // Mantener la última respuesta ante un fallo temporal.
      }
    }, 15000);
    return () => { solicitud.abort(); window.clearInterval(timer); };
  }, [ciudadanoId, setResultado]);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  async function cambiarEstado(id: number, estado: 'RESUELTO' | 'CERRADO') {
    if (!ciudadano) return;
    setGuardando(true);
    setMensaje('');
    try {
      const { data } = await apiClient.patch<ReportePropio>(`/reportes/${id}`, { estado });
      setResultado((actual) => actual?.usuarioId === ciudadano.id
        ? { ...actual, datos: actual.datos.map((reporte) => reporte.id === id ? { ...reporte, ...data, alertaTurbo: reporte.alertaTurbo ? { ...reporte.alertaTurbo, estado: 'FINALIZADA' } : null } : reporte) }
        : actual);
    } catch (err) {
      const detalle = isAxiosError(err) ? err.response?.data?.message : null;
      setMensaje(typeof detalle === 'string' ? detalle : 'No se pudo actualizar el reporte.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <AccountLayout title="Mis reportes" description="Consulta el estado de tus reportes y marca los casos resueltos.">
      <Link href="/perfil" className={accountSecondary}>Volver a mi perfil</Link>
      {loading ? <p role="status">Cargando tu cuenta…</p> : !ciudadano ? (
        <p className={accountCard}>Inicia sesión con una cuenta de ciudadano para ver tus reportes.</p>
      ) : (
        <>
          <div><Link href="/reportar" className={accountPrimary}>Crear reporte</Link></div>
          {mensaje && <p role="alert" className="text-rose-700">{mensaje}</p>}
          {error ? <p role="alert">No se pudieron cargar tus reportes.</p> :
            !datos ? <p role="status">Cargando tus reportes…</p> :
              datos.length === 0 ? <p className={accountCard}>Aún no tienes reportes.</p> : (
                <div className="grid gap-5 md:grid-cols-2">
                  {datos.map((reporte) => (
                    <article key={reporte.id} className={accountCard}>
                      <p className="text-sm font-bold text-indigo-700">{reporte.enviadoRevision ? (estados[reporte.estado] ?? reporte.estado) : 'Borrador'}</p>
                      <h2 className="mt-1 text-xl font-black">{reporte.nombre}</h2>
                      <p className="mt-1 text-sm text-slate-600">{reporte.barrioSector}</p>
                      {reporte.alertaTurbo && <EstadoTurbo alerta={reporte.alertaTurbo} ahora={ahora} />}
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Link href={`/reportes/${reporte.id}`} className={accountSecondary}>Ver detalles</Link>
                        {reporte.estado === 'PUBLICO' && (
                          <button disabled={guardando} className={accountPrimary} onClick={() => void cambiarEstado(reporte.id, 'RESUELTO')}>Marcar como resuelto</button>
                        )}
                        {['PUBLICO', 'RESUELTO'].includes(reporte.estado) && (
                          <button disabled={guardando} className={accountSecondary} onClick={() => void cambiarEstado(reporte.id, 'CERRADO')}>Cerrar reporte</button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
        </>
      )}
    </AccountLayout>
  );
}

function EstadoTurbo({ alerta, ahora }: { alerta: NonNullable<ReportePropio['alertaTurbo']>; ahora: number }) {
  const minutos = alerta.venceEn ? Math.max(0, Math.ceil((Date.parse(alerta.venceEn) - ahora) / 60000)) : 0;
  const activa = alerta.estado === 'ACTIVA' && minutos > 0;
  const estado = activa ? 'Activa' : alerta.estado === 'PENDIENTE' ? 'Pendiente de activación' : 'Finalizada';
  return <dl className="my-2 space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
    <div><dt className="inline font-semibold">Alerta Turbo </dt><dd className="inline">{estado}</dd></div>
    {activa && <div><dt className="inline font-semibold">Tiempo restante </dt><dd className="inline">{Math.floor(minutos / 1440)} d, {Math.floor(minutos % 1440 / 60)} h, {minutos % 60} min</dd></div>}
    {alerta.activadaEn && <div><dt className="inline font-semibold">Activación </dt><dd className="inline">{new Date(alerta.activadaEn).toLocaleString('es-CO')}</dd></div>}
    {alerta.venceEn && <div><dt className="inline font-semibold">Vencimiento </dt><dd className="inline">{new Date(alerta.venceEn).toLocaleString('es-CO')}</dd></div>}
    {alerta.estadoPago && <div><dt className="inline font-semibold">Pago </dt><dd className="inline">{alerta.estadoPago}</dd></div>}
    {alerta.montoCentavos !== null && <div><dt className="inline font-semibold">Valor pagado </dt><dd className="inline">{new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(alerta.montoCentavos / 100)} COP</dd></div>}
  </dl>;
}
