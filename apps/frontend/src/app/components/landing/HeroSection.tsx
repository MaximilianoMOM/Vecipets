'use client';

import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Search, PlusCircle } from 'lucide-react';
import BotonReportarProtegido from '@/app/reportes/components/BotonReportarProtegido';

const enlaceTarjeta = 'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto';

export default function HeroSection() {
    return (
        <section className="w-full bg-slate-50/50 px-4 py-12 md:px-8 md:py-20">
            <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-start lg:gap-12">
                <div className="mx-auto w-full max-w-2xl space-y-6 text-center lg:-translate-y-10 lg:text-left">
                    <div className="inline-flex items-center gap-2 rounded-full border border-blue-100/80 bg-blue-50 px-3.5 py-1.5 text-xs font-bold tracking-wide text-blue-700">
                        <span className="text-base">🐾</span> RED COMUNITARIA DE RESCATE Y ALERTA
                    </div>
                    <h1 className="text-4xl font-black leading-[1.15] tracking-tight text-slate-900 md:text-5xl lg:text-6xl">
                        Ayudamos a reunir <br className="hidden sm:inline" />
                        <span className="text-blue-600">familias con sus mascotas</span>
                    </h1>
                    <p className="mx-auto max-w-xl text-base leading-relaxed text-slate-600 md:text-lg lg:mx-0">
                        Si tu peludo se ha extraviado o encontraste un animal sin hogar en la calle, conéctate con la red vecinal más grande para su pronto regreso a casa.
                    </p>
                    <div className="mx-auto flex max-w-sm flex-col items-stretch justify-center gap-4 pt-2 sm:max-w-none sm:flex-row sm:items-center lg:justify-start">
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
                    <div className="mx-auto grid max-w-md grid-cols-3 gap-3 border-t border-slate-200/60 pt-8 sm:gap-4 lg:mx-0">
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
                <aside aria-labelledby="titulo-avistamiento-portada" className="mx-auto w-full min-w-0 max-w-lg rounded-[2rem] border border-blue-100 bg-white p-3 shadow-[0_20px_48px_-24px_rgba(30,64,175,0.35)] sm:p-4 lg:-translate-y-10">
                    <Image
                        src="/mascota-avistamientos.webp"
                        alt="Familia sentada en el parque con su golden retriever"
                        width={960}
                        height={640}
                        sizes="(max-width: 543px) calc(100vw - 32px), 512px"
                        className="h-auto w-full rounded-[1.25rem]"
                    />
                    <div className="space-y-3 px-2 pb-2 pt-4 sm:px-3 sm:pt-5">
                        <h2 id="titulo-avistamiento-portada" className="text-xl font-extrabold text-slate-900 sm:text-2xl">Detrás de cada reporte hay una familia esperando</h2>
                        <p className="text-sm leading-relaxed text-slate-600">Si ves una mascota perdida, anota dónde y cuándo la viste. Compartir ese dato puede ayudar a que vuelva a casa.</p>
                        <Link href="/reportes" className={enlaceTarjeta}>
                            Buscar reportes <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                    </div>
                </aside>
            </div>
        </section>
    );
}
