'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, X } from 'lucide-react';
import apiClient from '@/lib/api-client';
import { obtenerUrlImagen } from '@/lib/reporte-imagen';

type Aviso = {
  id: string;
  tipo: 'COMUNIDAD' | 'CONFIRMACION' | 'AVISTAMIENTO';
  avistamientoId?: number;
  estado: 'ACTIVA' | 'ENCONTRADA' | 'FINALIZADA' | 'RETIRADA';
  creadaEn: string;
  leidaEn: string | null;
  reporteId: number | null;
  contenido: { nombre: string; imagenUrl?: string; barrioSector: string; ciudad?: string | null } | null;
};
type Bandeja = { datos: Aviso[]; noLeidas: number };

export default function CampanitaTurbo() {
  const [abierta, setAbierta] = useState(false);
  const [bandeja, setBandeja] = useState<Bandeja | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const contenedor = useRef<HTMLDivElement>(null);
  const campana = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!abierta) return;

    const cerrarFuera = (event: PointerEvent) => {
      if (contenedor.current && !event.composedPath().includes(contenedor.current)) {
        setAbierta(false);
      }
    };
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setAbierta(false);
      campana.current?.focus();
    };

    document.addEventListener('pointerdown', cerrarFuera, true);
    document.addEventListener('keydown', cerrarConEscape);
    return () => {
      document.removeEventListener('pointerdown', cerrarFuera, true);
      document.removeEventListener('keydown', cerrarConEscape);
    };
  }, [abierta]);

  useEffect(() => {
    const solicitud = new AbortController();
    const consultar = async () => {
      try {
        const [turbo, avistamientos] = await Promise.allSettled([
          apiClient.get<Bandeja>('/notificaciones/turbo', { signal: solicitud.signal }),
          apiClient.get<Bandeja>('/notificaciones/avistamientos', { signal: solicitud.signal }),
        ]);
        if (solicitud.signal.aborted) return;
        const alertas = turbo.status === 'fulfilled' ? turbo.value.data : null;
        const pistas = avistamientos.status === 'fulfilled' ? avistamientos.value.data : null;
        if (alertas || pistas) {
          const datos = [
            ...(alertas?.datos ?? []),
            ...(pistas?.datos ?? []).map(aviso => ({ ...aviso, tipo: 'AVISTAMIENTO' as const })),
          ].sort((a, b) => Date.parse(b.creadaEn) - Date.parse(a.creadaEn));
          setBandeja({ datos, noLeidas: (alertas?.noLeidas ?? 0) + (pistas?.noLeidas ?? 0) });
        }
        setError(!alertas || !pistas);
      } catch {
        if (!solicitud.signal.aborted) setError(true);
      }
    };
    void consultar();
    const timer = window.setInterval(() => void consultar(), 15000);
    return () => { solicitud.abort(); window.clearInterval(timer); };
  }, [revision]);

  async function marcar(aviso?: Aviso) {
    try {
      if (aviso) {
        const categoria = aviso.tipo === 'AVISTAMIENTO' ? 'avistamientos' : 'turbo';
        await apiClient.patch(`/notificaciones/${categoria}/${aviso.id}/leida`);
      } else {
        await Promise.all([
          apiClient.patch('/notificaciones/turbo/leidas'),
          apiClient.patch('/notificaciones/avistamientos/leidas'),
        ]);
      }
      setRevision(valor => valor + 1);
    } catch {
      setError(true);
    }
  }

  return <div ref={contenedor} className="lg:relative">
    <button ref={campana} type="button" aria-label={`Notificaciones, ${bandeja?.noLeidas ?? 0} no leídas`}
      aria-expanded={abierta} aria-controls={abierta ? panelId : undefined} onClick={() => setAbierta(valor => !valor)}
      className="relative rounded-lg p-2 text-slate-700 hover:bg-slate-100">
      <Bell aria-hidden="true" size={21} />
      {!!bandeja?.noLeidas && <span className="absolute -right-1 -top-1 rounded-full bg-red-700 px-1 text-xs text-white">{bandeja.noLeidas}</span>}
    </button>
    {abierta && <section id={panelId} aria-labelledby={`${panelId}-titulo`}
      className="absolute inset-x-2 top-full z-50 mx-auto mt-2 flex max-h-[min(34rem,calc(100dvh-6rem))] max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:inset-x-4 lg:left-auto lg:right-0 lg:mx-0 lg:w-[28rem]">
      <div className="shrink-0 border-b border-slate-200 px-3 py-1 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2 id={`${panelId}-titulo`} className="font-bold text-slate-900">Notificaciones</h2>
          <button type="button" aria-label="Cerrar notificaciones" onClick={() => { setAbierta(false); campana.current?.focus(); }}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {!!bandeja?.noLeidas && <button type="button" onClick={() => void marcar()} className="min-h-11 text-left text-sm font-semibold text-blue-700 hover:underline">Marcar todas como leídas</button>}
      </div>
      {error && <p role="status" className="px-3 py-2 text-sm">No fue posible actualizar las notificaciones.</p>}
      {bandeja?.datos.length === 0 && <p className="p-3 text-sm">Aún no tienes notificaciones.</p>}
      <ul className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin] sm:p-3">
        {bandeja?.datos.map(aviso => {
          const datos = aviso.contenido;
          const titulo = aviso.tipo === 'AVISTAMIENTO' ? 'Nuevo avistamiento'
            : aviso.estado === 'ENCONTRADA' ? 'Mascota encontrada'
            : aviso.estado === 'RETIRADA' ? 'Reporte retirado'
              : aviso.estado === 'FINALIZADA' ? 'Alerta Turbo finalizada'
                : aviso.tipo === 'CONFIRMACION' ? 'Tu Alerta Turbo está activa' : '⚡ ALERTA TURBO — MASCOTA PERDIDA';
          return <li key={`${aviso.tipo}-${aviso.id}`} className={`rounded-lg border border-slate-200 p-2.5 text-sm sm:p-3 ${aviso.leidaEn ? 'bg-white' : 'bg-amber-50'}`}>
            <div className="flex items-start gap-3">
              {datos?.imagenUrl && <img src={obtenerUrlImagen(datos.imagenUrl)} alt={datos.nombre} className="h-14 w-14 shrink-0 rounded-lg object-cover sm:h-16 sm:w-16" />}
              <div className="min-w-0 space-y-1 break-words">
                <p className="font-bold text-slate-900">{titulo}</p>
                {datos && <p className="text-slate-700"><strong>{datos.nombre}</strong> · {[datos.barrioSector, datos.ciudad].filter(Boolean).join(', ')}</p>}
                {aviso.estado === 'ACTIVA' && aviso.tipo === 'COMUNIDAD' && <p className="text-slate-700">Ayúdanos a encontrar a {datos?.nombre}. Consulta su reporte si tienes información.</p>}
                <time dateTime={aviso.creadaEn} className="block text-sm text-slate-600">{new Date(aviso.creadaEn).toLocaleString('es-CO')}</time>
              </div>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-blue-700">
              {aviso.reporteId && <Link href={`/reportes/${aviso.reporteId}${aviso.avistamientoId ? `#avistamiento-${aviso.avistamientoId}` : ''}`} className="inline-flex min-h-11 items-center font-semibold hover:underline" onClick={() => { setAbierta(false); if (!aviso.leidaEn) void marcar(aviso); }}>{aviso.avistamientoId ? 'Ver avistamiento' : 'Ver reporte'}</Link>}
              {!aviso.leidaEn && <button type="button" className="min-h-11 text-left font-semibold hover:underline" onClick={() => void marcar(aviso)}>Marcar como leída</button>}
            </div>
          </li>;
        })}
      </ul>
    </section>}
  </div>;
}
