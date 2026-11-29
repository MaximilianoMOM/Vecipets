'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import apiClient from '@/lib/api-client';
import { obtenerUrlImagen } from '@/lib/reporte-imagen';

type Aviso = {
  id: string;
  tipo: 'COMUNIDAD' | 'CONFIRMACION';
  estado: 'ACTIVA' | 'ENCONTRADA' | 'FINALIZADA' | 'RETIRADA';
  creadaEn: string;
  leidaEn: string | null;
  reporteId: number | null;
  contenido: { nombre: string; imagenUrl: string; barrioSector: string; ciudad: string | null } | null;
};
type Bandeja = { datos: Aviso[]; noLeidas: number };

export default function CampanitaTurbo() {
  const [abierta, setAbierta] = useState(false);
  const [bandeja, setBandeja] = useState<Bandeja | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const solicitud = new AbortController();
    const consultar = async () => {
      try {
        const { data } = await apiClient.get<Bandeja>('/notificaciones/turbo', { signal: solicitud.signal });
        if (!solicitud.signal.aborted) { setBandeja(data); setError(false); }
      } catch {
        if (!solicitud.signal.aborted) setError(true);
      }
    };
    void consultar();
    const timer = window.setInterval(() => void consultar(), 15000);
    return () => { solicitud.abort(); window.clearInterval(timer); };
  }, [revision]);

  async function marcar(id?: string) {
    try {
      await apiClient.patch(id ? `/notificaciones/turbo/${id}/leida` : '/notificaciones/turbo/leidas');
      setRevision(valor => valor + 1);
    } catch {
      setError(true);
    }
  }

  return <div className="relative" onKeyDown={event => { if (event.key === 'Escape') setAbierta(false); }}>
    <button type="button" aria-label={`Notificaciones, ${bandeja?.noLeidas ?? 0} no leídas`}
      aria-expanded={abierta} onClick={() => setAbierta(!abierta)}
      className="relative rounded-lg p-2 text-slate-700 hover:bg-slate-100">
      <Bell aria-hidden="true" size={21} />
      {!!bandeja?.noLeidas && <span className="absolute -right-1 -top-1 rounded-full bg-red-700 px-1 text-xs text-white">{bandeja.noLeidas}</span>}
    </button>
    {abierta && <section aria-label="Notificaciones" className="absolute right-0 z-50 mt-2 w-[min(19rem,80vw)] rounded-xl border bg-white p-3 shadow-xl">
      {!!bandeja?.noLeidas && <button type="button" onClick={() => void marcar()} className="mb-2 text-sm font-semibold text-indigo-700">Marcar todas como leídas</button>}
      {error && <p role="status" className="text-sm">No fue posible actualizar las notificaciones.</p>}
      {bandeja?.datos.length === 0 && <p className="text-sm">Aún no tienes notificaciones.</p>}
      <ul className="max-h-96 space-y-2 overflow-auto">
        {bandeja?.datos.map(aviso => {
          const datos = aviso.contenido;
          const titulo = aviso.estado === 'ENCONTRADA' ? 'Mascota encontrada'
            : aviso.estado === 'RETIRADA' ? 'Reporte retirado'
              : aviso.estado === 'FINALIZADA' ? 'Alerta Turbo finalizada'
                : aviso.tipo === 'CONFIRMACION' ? 'Tu Alerta Turbo está activa' : '⚡ ALERTA TURBO — MASCOTA PERDIDA';
          return <li key={aviso.id} className={`rounded-lg p-2 text-sm ${aviso.leidaEn ? 'bg-white' : 'bg-amber-50'}`}>
            {datos?.imagenUrl && <img src={obtenerUrlImagen(datos.imagenUrl)} alt={datos.nombre} className="mb-1 h-14 w-14 rounded object-cover" />}
            <p className="font-bold">{titulo}</p>
            {datos && <p>{datos.nombre} · {[datos.barrioSector, datos.ciudad].filter(Boolean).join(', ')}</p>}
            {aviso.estado === 'ACTIVA' && aviso.tipo === 'COMUNIDAD' && <p>Ayúdanos a encontrar a {datos?.nombre}. Consulta su reporte si tienes información.</p>}
            <time dateTime={aviso.creadaEn}>{new Date(aviso.creadaEn).toLocaleString('es-CO')}</time>
            <div className="flex flex-wrap gap-2 text-indigo-700">
              {aviso.reporteId && <Link href={`/reportes/${aviso.reporteId}`} onClick={() => { setAbierta(false); if (!aviso.leidaEn) void marcar(aviso.id); }}>Ver reporte</Link>}
              {!aviso.leidaEn && <button type="button" onClick={() => void marcar(aviso.id)}>Marcar como leída</button>}
            </div>
          </li>;
        })}
      </ul>
    </section>}
  </div>;
}
