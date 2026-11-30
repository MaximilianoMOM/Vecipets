'use client';

import Link from 'next/link';
import { Search, PlusCircle } from 'lucide-react';
import BotonReportarProtegido from '@/app/reportes/components/BotonReportarProtegido';

export default function HeroSection() {
    return (
        <section className="w-full bg-slate-50/50 px-4 py-12 md:px-8 md:py-20">
            <div className="mx-auto max-w-7xl space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-100/80 bg-blue-50 px-3.5 py-1.5 text-xs font-bold tracking-wide text-blue-700">
                    <span className="text-base">🐾</span> RED COMUNITARIA DE RESCATE Y ALERTA
                </div>
                <h1 className="text-4xl font-black leading-[1.15] tracking-tight text-slate-900 md:text-5xl lg:text-6xl">
                    Ayudamos a reunir <br className="hidden sm:inline" />
                    <span className="text-blue-600">familias con sus mascotas</span>
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-slate-600 md:text-lg">
                    Si tu peludo se ha extraviado o encontraste un animal sin hogar en la calle, conéctate con la red vecinal más grande para su pronto regreso a casa.
                </p>
                <div className="flex flex-col items-stretch gap-4 pt-2 sm:flex-row sm:items-center">
                    <BotonReportarProtegido
                        className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-amber-400 px-6 py-3.5 text-sm font-bold text-slate-900 shadow-md transition-all duration-200 hover:bg-amber-500 hover:shadow-lg active:scale-95"
                    >
                        <PlusCircle className="h-5 w-5" aria-hidden="true" />
                        <span>Reportar Mascota Perdida</span>
                    </BotonReportarProtegido>
                    <Link
                        href="/reportes"
                        className="inline-flex items-center justify-center gap-2.5 rounded-2xl border border-blue-200 bg-white px-6 py-3.5 text-sm font-bold text-blue-600 shadow-sm transition-all duration-200 hover:bg-slate-50 hover:shadow active:scale-95"
                    >
                        <Search className="h-5 w-5" aria-hidden="true" />
                        <span>Buscar Mascotas</span>
                    </Link>
                </div>
                <div className="grid max-w-md grid-cols-3 gap-4 border-t border-slate-200/60 pt-8">
                    <div>
                        <p className="text-2xl font-black text-blue-600 md:text-3xl">1,240+</p>
                        <p className="text-xs font-medium text-slate-500">Reuniones Exitosas</p>
                    </div>
                    <div>
                        <p className="text-2xl font-black text-amber-500 md:text-3xl">480+</p>
                        <p className="text-xs font-medium text-slate-500">Reportes Activos</p>
                    </div>
                    <div>
                        <p className="text-2xl font-black text-emerald-600 md:text-3xl">85+</p>
                        <p className="text-xs font-medium text-slate-500">Refugios Aliados</p>
                    </div>
                </div>
            </div>
        </section>
    );
}
