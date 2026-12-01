'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Eye, Loader2 } from 'lucide-react';
import apiClient from '@/lib/api-client';
import { obtenerUrlImagen } from '@/lib/reporte-imagen';

type Registro = {
  id: string;
  reporteId: number;
  nombre: string;
  usuario: string;
  imagenUrl: string | null;
  tipo: 'NORMAL' | 'TURBO';
  estado: 'APROBADO' | 'RECHAZADO';
  fecha: string | null;
  tipoFecha: 'PUBLICACION' | 'ACTIVACION' | null;
  pagoId: number | null;
  referencia: string | null;
  estadoPago: string | null;
  montoCentavos: number | null;
  moneda: string | null;
};

type PaginaHistorial = { datos: Registro[]; total: number; totalPaginas: number };
const campo = 'mt-1 min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800';
const boton = 'min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 disabled:opacity-50';
const fechaColombia = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });

export default function HistorialReportes({ revision }: { revision: number }) {
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [pagina, setPagina] = useState(1);
  const [historial, setHistorial] = useState<PaginaHistorial | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const consulta = new AbortController();
    setCargando(true);
    setError(false);
    void apiClient.get<PaginaHistorial>('/reportes/moderacion/historial', {
      params: { ...filtros, pagina }, signal: consulta.signal,
    }).then(({ data }) => {
      if (consulta.signal.aborted) return;
      if (pagina > data.totalPaginas) setPagina(data.totalPaginas);
      else setHistorial(data);
    }).catch(() => {
      if (!consulta.signal.aborted) setError(true);
    }).finally(() => {
      if (!consulta.signal.aborted) setCargando(false);
    });
    return () => consulta.abort();
  }, [filtros, pagina, revision]);

  function filtrar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valores = new FormData(event.currentTarget);
    setPagina(1);
    setFiltros(Object.fromEntries([...valores].flatMap(([clave, valor]) =>
      typeof valor === 'string' && valor.trim() ? [[clave, valor.trim()]] : [],
    )));
  }

  return <section aria-label="Historial de reportes" className="min-w-0 space-y-4">
    <form onSubmit={filtrar} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="min-w-0 text-xs font-bold text-slate-700">Buscar por ID, título o usuario
        <input name="buscar" type="search" maxLength={150} className={campo} placeholder="Ej. #42 o Luna" />
      </label>
      <label className="min-w-0 text-xs font-bold text-slate-700">Estado
        <select name="estado" className={campo}><option value="">Todos</option><option value="APROBADO">Aprobados</option><option value="RECHAZADO">Rechazados</option></select>
      </label>
      <label className="min-w-0 text-xs font-bold text-slate-700">Tipo de reporte
        <select name="tipo" className={campo}><option value="">Todos los tipos</option><option value="NORMAL">Normal</option><option value="TURBO">Alerta Turbo</option></select>
      </label>
      <label className="min-w-0 text-xs font-bold text-slate-700">Fecha
        <input name="fecha" type="date" className={campo} />
      </label>
      <button type="submit" className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 sm:justify-self-start">Aplicar filtros</button>
    </form>

    {cargando ? <p role="status" className="flex items-center gap-2 p-4 text-sm text-slate-600"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> Cargando historial…</p>
      : error ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">No fue posible cargar el historial. Vuelve a aplicar los filtros para reintentar.</p>
      : historial && <>
        {historial.datos.length === 0 ? <p className="rounded-xl bg-white p-4 text-sm text-slate-600">No hay registros para estos filtros.</p> : (
          <ul className="space-y-3">
            {historial.datos.map(registro => {
              const imagen = obtenerUrlImagen(registro.imagenUrl ?? undefined);
              return <li key={registro.id} className="flex min-w-0 flex-wrap items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:gap-4">
                {imagen && <img src={imagen} alt={`Foto de ${registro.nombre}`} loading="lazy" className="h-16 w-16 shrink-0 rounded-xl object-cover sm:h-20 sm:w-20" />}
                <div className="min-w-0 flex-1 space-y-1 break-words text-sm text-slate-700">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${registro.estado === 'APROBADO' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{registro.estado === 'APROBADO' ? 'Aprobado' : 'Rechazado'}</span>
                    <span className="text-xs font-semibold">{registro.tipo === 'TURBO' ? 'Alerta Turbo' : 'Normal'}</span>
                  </div>
                  <h3 className="font-black text-slate-900">#{registro.reporteId} · {registro.nombre}</h3>
                  <p>Usuario: {registro.usuario}</p>
                  <p>{registro.tipoFecha === 'ACTIVACION' ? 'Activación' : registro.tipoFecha === 'PUBLICACION' ? 'Publicación' : 'Fecha de gestión'}: {registro.fecha ? fechaColombia.format(new Date(registro.fecha)) : 'No disponible'}</p>
                  {registro.estado === 'RECHAZADO' && <p>Motivo del rechazo: No disponible</p>}
                  {registro.pagoId !== null && <p className="break-all">Pago: {registro.estadoPago} · {registro.montoCentavos === null ? 'No disponible' : `${(registro.montoCentavos / 100).toLocaleString('es-CO')} ${registro.moneda}`} · {registro.referencia}</p>}
                </div>
                <Link href={`/reportes/${registro.reporteId}`} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-bold text-slate-800 hover:bg-slate-200 sm:w-auto"><Eye aria-hidden="true" className="h-4 w-4" /> Ver detalle</Link>
              </li>;
            })}
          </ul>
        )}
        {historial.total > 0 && <nav aria-label="Paginación del historial" className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
          <button className={boton} type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span aria-live="polite">Página {pagina} de {historial.totalPaginas} · {historial.total} registros</span>
          <button className={boton} type="button" disabled={pagina >= historial.totalPaginas} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
        </nav>}
      </>}
  </section>;
}
