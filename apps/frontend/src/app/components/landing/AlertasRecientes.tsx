'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { TarjetaReporte } from '@/app/reportes/components/TarjetaReportes';
import { consultarReportesNormales, useReportesPortada } from './useReportesPortada';

export default function AlertasRecientes() {
    const { datos, estado } = useReportesPortada(consultarReportesNormales);

    return (
        <section id="reportes" className="py-16 bg-white">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col md:flex-row md:items-end justify-between mb-10">
                    <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-rose-500">Alertas Recientes</span>
                        <h2 className="text-3xl font-extrabold text-slate-900 mt-1">Mascotas que necesitan ayuda urgente</h2>
                    </div>
                    <Link
                        href="/reportes"
                        className="text-sm font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 mt-2 md:mt-0"
                    >
                        Ver todos los reportes <ChevronRight size={16} />
                    </Link>
                </div>

                {!!datos?.length ? (
                    <div className="grid md:grid-cols-3 gap-6">
                        {datos.map(reporte => (
                            <TarjetaReporte key={reporte.id} mascota={reporte} href={`/reportes/${reporte.id}`} />
                        ))}
                    </div>
                ) : (
                    <p role="status" className="text-sm text-slate-500">
                        {estado === 'cargando' ? 'Cargando reportes?' : estado === 'error' ? 'No se pudieron cargar los reportes.' : 'No hay reportes disponibles.'}
                    </p>
                )}
            </div>
        </section>
    );
}
