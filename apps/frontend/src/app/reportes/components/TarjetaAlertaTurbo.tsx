import FotoReporte from '@/app/components/common/FotoReporte';
import Link from 'next/link';
import { Calendar, Eye, MapPin } from 'lucide-react';
import type { MascotaReporte } from './TarjetaReportes';
import { obtenerUrlImagen } from '@/lib/reporte-imagen';

export const bordeAlertaTurbo = 'border-red-500 shadow-[0_0_16px_rgba(220,38,38,0.54),0_4px_10px_rgba(127,29,29,0.18)]';
export const etiquetaAlertaTurbo = '⚡ ALERTA TURBO';

export function TarjetaAlertaTurbo({ mascota, vista = 'listado' }: {
  mascota: MascotaReporte;
  vista?: 'listado' | 'carrusel';
}) {
  const enlace = `/reportes/${mascota.id}`;
  const imagen = mascota.imagenUrl?.trim() || mascota.imagen?.trim();
  const ubicacion = [mascota.barrioSector || mascota.barrio, mascota.ciudad].filter(Boolean).join(', ');
  const fecha = mascota.fechaEvento || mascota.fecha || 'Reciente';
  const enCarrusel = vista === 'carrusel';
  const insignia = (
    <span className={`inline-flex items-center gap-1 rounded-full bg-red-700 px-3 py-1 text-xs font-black tracking-wider text-white shadow-sm ${enCarrusel ? '' : 'absolute left-3 top-3'}`}>
      {etiquetaAlertaTurbo}
    </span>
  );
  const verDetalles = (
    <Link href={enlace} className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-md hover:bg-white">
      <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Ver detalles
    </Link>
  );

  return (
    <article className={`flex min-w-0 flex-col overflow-hidden rounded-3xl border bg-white ${bordeAlertaTurbo} ${enCarrusel ? 'transition-[transform,box-shadow] duration-300 hover:shadow-[0_8px_20px_rgba(220,38,38,0.5)] motion-safe:hover:-translate-y-1' : ''}`}>
      {enCarrusel && <div className="px-3 py-2">{insignia}</div>}
      <div className={`relative w-full shrink-0 overflow-hidden bg-slate-100 ${enCarrusel ? 'aspect-[4/3] max-h-80' : 'h-48'}`}>
        <FotoReporte
          src={obtenerUrlImagen(imagen)}
          alt={mascota.nombre}
          className={`h-full w-full ${enCarrusel ? 'object-contain object-center' : 'object-cover'}`}
        />
        {!enCarrusel && insignia}
        {verDetalles}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-base font-black text-red-900" title={mascota.nombre}>{mascota.nombre}</h3>
            <p className="truncate text-xs font-medium text-slate-500">
              {[mascota.especie, mascota.raza].filter(Boolean).join(' • ')}
            </p>
          </div>
          {String(mascota.recompensa ?? '').trim() && (
            <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 ring-1 ring-inset ring-amber-300">
              Recompensa
            </span>
          )}
        </div>

        <div className="text-xs text-slate-600">
          {ubicacion && (
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="truncate" title={ubicacion}>{ubicacion}</span>
            </p>
          )}
          <p className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate" title={fecha}>Visto: {fecha}</span>
          </p>
        </div>

        <p className="line-clamp-2 break-words text-xs text-slate-600">{mascota.descripcion}</p>

        <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-1 text-center text-xs font-semibold leading-3">
          <Link href={`${enlace}#avistamientos`} className="inline-flex min-h-7 shrink-0 items-center justify-center rounded-full bg-red-700 px-2.5 text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700">
            Lo vi
          </Link>
        </div>
      </div>
    </article>
  );
}
