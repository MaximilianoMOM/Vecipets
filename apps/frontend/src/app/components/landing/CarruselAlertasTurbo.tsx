'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TarjetaAlertaTurbo } from '@/app/reportes/components/TarjetaAlertaTurbo';
import { consultarAlertasDestacadas, useReportesPortada } from './useReportesPortada';

export default function CarruselAlertasTurbo() {
    const { datos } = useReportesPortada(consultarAlertasDestacadas);
    const carrusel = useRef<HTMLUListElement>(null);
    const [ahora, setAhora] = useState(0);
    const alertas = (datos ?? []).filter(alerta => Date.parse(alerta.venceEn) > Math.max(ahora, Date.now()));
    const proximoVencimiento = Math.min(...alertas.map(alerta => Date.parse(alerta.venceEn)));

    useEffect(() => {
        if (!Number.isFinite(proximoVencimiento)) return;
        const timer = window.setTimeout(
            () => setAhora(Date.now()),
            Math.max(0, proximoVencimiento - Date.now()),
        );
        return () => window.clearTimeout(timer);
    }, [proximoVencimiento]);

    function mover(direccion: -1 | 1) {
        const lista = carrusel.current;
        const primera = lista?.children.item(0);
        const segunda = lista?.children.item(1);
        if (!lista || !primera || !segunda) return;

        const limite = lista.scrollWidth - lista.clientWidth;
        const paso = segunda.getBoundingClientRect().left - primera.getBoundingClientRect().left;
        let posicion = lista.scrollLeft + direccion * paso;
        if (direccion === 1 && lista.scrollLeft >= limite - 1) posicion = 0;
        if (direccion === -1 && lista.scrollLeft <= 1) posicion = limite;
        lista.scrollTo({ left: posicion });
    }

    if (alertas.length === 0) return null;

    const alineacion = alertas.length === 1 ? 'justify-center' : alertas.length === 2 ? 'lg:justify-center' : '';

    return (
        <section aria-labelledby="titulo-alertas-turbo" className="border-t border-slate-200 bg-slate-50 py-10">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="mb-3 flex items-center justify-between gap-3">
                    <h2 id="titulo-alertas-turbo" className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                        Alertas Turbo activas
                    </h2>
                    {alertas.length > 1 && (
                        <div className={`flex shrink-0 gap-2 ${alertas.length === 2 ? 'md:hidden' : alertas.length === 3 ? 'lg:hidden' : ''}`}>
                            <button type="button" aria-label="Alerta anterior" aria-controls="alertas-turbo" onClick={() => mover(-1)} className="grid h-11 w-11 place-items-center rounded-full border border-blue-200 bg-white text-blue-700 hover:bg-blue-50">
                                <ChevronLeft aria-hidden="true" className="h-5 w-5" />
                            </button>
                            <button type="button" aria-label="Alerta siguiente" aria-controls="alertas-turbo" onClick={() => mover(1)} className="grid h-11 w-11 place-items-center rounded-full border border-blue-200 bg-white text-blue-700 hover:bg-blue-50">
                                <ChevronRight aria-hidden="true" className="h-5 w-5" />
                            </button>
                        </div>
                    )}
                </div>
                <ul id="alertas-turbo" ref={carrusel} className={`grid auto-cols-[100%] grid-flow-col snap-x snap-mandatory gap-6 overflow-x-auto scroll-px-4 p-4 motion-safe:scroll-smooth md:auto-cols-[calc((100%_-_1.5rem)/2)] lg:auto-cols-[calc((100%_-_3rem)/3)] ${alineacion}`}>
                    {alertas.map(alerta => (
                        <li key={alerta.id} className="grid min-w-0 snap-start">
                            <TarjetaAlertaTurbo mascota={alerta} vista="carrusel" />
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
