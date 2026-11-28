'use client';

import FotoReporte from '@/app/components/common/FotoReporte';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Search, PlusCircle, MapPin, Tag, Eye } from 'lucide-react';
import BotonReportarProtegido from '@/app/reportes/components/BotonReportarProtegido';

import { bordeAlertaTurbo, etiquetaAlertaTurbo } from '@/app/reportes/components/TarjetaAlertaTurbo';
import { obtenerUrlImagen } from '@/lib/reporte-imagen';
import { consultarAlertasDestacadas, useReportesPortada } from './useReportesPortada';

const claseTarjeta = 'group relative w-full max-w-sm bg-white rounded-3xl p-4 border transition-all duration-500 ease-out transform hover:-translate-y-3 animate-bounce-slow';
const tiempoRelativo = new Intl.RelativeTimeFormat('es-CO', { numeric: 'always', style: 'short' });

function tiempoTranscurrido(publicadaEn: string) {
    const minutos = Math.max(0, Math.floor((Date.now() - Date.parse(publicadaEn)) / 60000));
    if (minutos < 1) return 'Ahora';
    if (minutos < 60) return tiempoRelativo.format(-minutos, 'minute');
    if (minutos < 1440) return tiempoRelativo.format(-Math.floor(minutos / 60), 'hour');
    return tiempoRelativo.format(-Math.floor(minutos / 1440), 'day');
}

export default function HeroSection() {
    const { datos, estado } = useReportesPortada(consultarAlertasDestacadas);
    const [indice, setIndice] = useState(0);
    const [ahora, setAhora] = useState(0);
    const alertas = (datos ?? []).filter(alerta => Date.parse(alerta.venceEn) > (ahora || Date.now()));
    const proximoVencimiento = Math.min(...alertas.map(alerta => Date.parse(alerta.venceEn)));
    const alerta = alertas[indice % alertas.length];

    useEffect(() => {
        if (!Number.isFinite(proximoVencimiento)) return;
        const timer = window.setTimeout(() => setAhora(Date.now()), Math.max(0, proximoVencimiento - Date.now()));
        return () => window.clearTimeout(timer);
    }, [proximoVencimiento]);

    useEffect(() => {
        if (alertas.length < 2) return;
        const timer = window.setInterval(() => setIndice(actual => (actual + 1) % alertas.length), 5000);
        return () => window.clearInterval(timer);
    }, [alertas.length]);

    return (
        <section className="relative w-full bg-slate-50/50 py-12 md:py-20 px-4 md:px-8 overflow-hidden">
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">

                {/* COLUMNA IZQUIERDA: TEXTOS Y BOTONES */}
                <div className="lg:col-span-7 space-y-6 text-left">

                    {/* Badge superior */}
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-50 border border-indigo-100/80 text-indigo-700 text-xs font-bold tracking-wide">
                        <span className="text-base">🐾</span> RED COMUNITARIA DE RESCATE Y ALERTA
                    </div>

                    {/* Título Principal */}
                    <h1 className="text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 tracking-tight leading-[1.15]">
                        Ayudamos a reunir <br className="hidden sm:inline" />
                        <span className="text-blue-600">familias con sus mascotas</span>
                    </h1>

                    {/* Subtítulo */}
                    <p className="text-slate-600 text-base md:text-lg max-w-xl font-normal leading-relaxed">
                        Si tu peludo se ha extraviado o encontraste un animal sin hogar en la calle, conéctate con la red vecinal más grande para su pronto regreso a casa.
                    </p>

                    {/* Botones de Acción Principal */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-2">

                        {/* Botón 1: Redirige a Formulario de Reporte */}
                        <BotonReportarProtegido
                            className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold text-sm rounded-2xl shadow-md hover:shadow-lg transition-all duration-200 transform active:scale-95"
                        >
                            <PlusCircle className="w-5 h-5 text-slate-900" />
                            <span>Reportar Mascota Perdida</span>
                        </BotonReportarProtegido>

                        {/* Botón 2: Redirige al Feed Global de Reportes */}
                        <Link
                            href="/reportes"
                            className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-white hover:bg-slate-50 text-indigo-600 font-bold text-sm rounded-2xl border border-indigo-200 shadow-sm hover:shadow transition-all duration-200 transform active:scale-95"
                        >
                            <Search className="w-5 h-5 text-indigo-600" />
                            <span>Buscar Mascotas</span>
                        </Link>

                    </div>

                    {/* Métricas rápidas en la parte inferior */}
                    <div className="pt-8 border-t border-slate-200/60 grid grid-cols-3 gap-4 max-w-md">
                        <div>
                            <p className="text-2xl md:text-3xl font-black text-indigo-600">1,240+</p>
                            <p className="text-xs font-medium text-slate-500">Reuniones Exitosas</p>
                        </div>
                        <div>
                            <p className="text-2xl md:text-3xl font-black text-amber-500">480+</p>
                            <p className="text-xs font-medium text-slate-500">Reportes Activos</p>
                        </div>
                        <div>
                            <p className="text-2xl md:text-3xl font-black text-emerald-600">85+</p>
                            <p className="text-xs font-medium text-slate-500">Refugios Aliados</p>
                        </div>
                    </div>

                </div>

                {/* COLUMNA DERECHA: TARJETA INTERACTIVA CON ANIMACIÓN FLOTANTE */}
                <div className="lg:col-span-5 flex justify-center">

                    {alerta ? (
                    <Link href={`/reportes/${alerta.id}`} className={claseTarjeta + ' ' + bordeAlertaTurbo}>
                        <div className="relative w-full h-64 rounded-2xl overflow-hidden bg-slate-100">
                            <div className="absolute top-3 left-3 z-10 bg-rose-500 text-white font-black text-[10px] tracking-wider uppercase px-3 py-1 rounded-full shadow-md flex items-center gap-1">
                                <span>{etiquetaAlertaTurbo} - {alerta.tipo === 'PERDIDA' ? 'PERDIDA' : 'ENCONTRADA'}</span>
                            </div>
                            <FotoReporte
                                src={obtenerUrlImagen(alerta.imagenUrl)}
                                alt={alerta.nombre}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-md">
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Ver detalles
                            </span>
                        </div>
                        <div className="mt-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="truncate text-lg font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                                    {alerta.nombre} <span className="text-slate-500 font-normal text-sm">({alerta.raza?.trim() || alerta.especie})</span>
                                </h3>
                                <span className="shrink-0 text-xs font-medium text-slate-400">{tiempoTranscurrido(alerta.creadoEn)}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500">
                                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                <span className="truncate">{[alerta.barrioSector, alerta.ciudad].filter(Boolean).join(', ')}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                                {alerta.recompensa?.trim() && (
                                    <span className="min-w-0 inline-flex items-center gap-1 bg-amber-50 text-amber-700 font-bold text-xs px-2.5 py-1 rounded-lg border border-amber-200/60">
                                        <Tag className="w-3 h-3 shrink-0" /> Recompensa
                                    </span>
                                )}
                                <span className="ml-auto shrink-0 min-h-[26px] text-xs font-bold text-indigo-600 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                                    Ver caso completo <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                            </div>
                        </div>
                    </Link>
                    ) : (
                        <div className={claseTarjeta + ' border-slate-100 shadow-xl hover:shadow-2xl'}>
                            <div role="status" className="relative w-full h-64 rounded-2xl overflow-hidden bg-slate-100 flex items-center justify-center px-4 text-center text-sm text-slate-500">
                                {estado === 'cargando' ? 'Cargando alertas Turbo?' : estado === 'error' ? 'No se pudieron cargar las alertas Turbo.' : 'No hay alertas Turbo activas.'}
                            </div>
                            <div aria-hidden="true" className="mt-4 h-[99px]" />
                        </div>
                    )}

                </div>

            </div>
        </section>
    );
}