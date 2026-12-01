'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { FiltrosReportes } from './components/FiltrosReportes';
import { TarjetaReporte, MascotaReporte } from './components/TarjetaReportes';

import { Sparkles, PlusCircle, Loader2 } from 'lucide-react';
import BotonReportarProtegido from './components/BotonReportarProtegido';
import { TarjetaAlertaTurbo } from './components/TarjetaAlertaTurbo';
import { useRouter } from 'next/navigation';
import apiClient from '@/lib/api-client';

export default function ReportesPage() {
    const [reportes, setReportes] = useState<MascotaReporte[]>([]);
    const [alertasTurbo, setAlertasTurbo] = useState<{ id: number; venceEn: string }[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [busqueda, setBusqueda] = useState('');
    const [filtroEspecie, setFiltroEspecie] = useState('todas');
    const [filtroEstado, setFiltroEstado] = useState('todos');
    const [filtroMunicipio, setFiltroMunicipio] = useState('todos');

    const router = useRouter();

    const cargarReportes = useCallback(async (signal: AbortSignal, silencioso = false) => {
        if (!silencioso) { setCargando(true); setError(null); }

        try {
            const params: Record<string, string | number> = {
                limite: 60,
                pagina: 1,
            };

            if (busqueda.trim()) {
                params.busqueda = busqueda.trim();
            }

            if (filtroEspecie && filtroEspecie !== 'todas') {
                params.especie = filtroEspecie;
            }

            if (filtroEstado && filtroEstado !== 'todos') {
                params.tipo = filtroEstado === 'perdida' ? 'PERDIDA' : 'HALLAZGO';
            }

            if (filtroMunicipio && filtroMunicipio !== 'todos') {
                params.ciudad = filtroMunicipio;
            }

            const [respuesta, turbo] = await Promise.all([
                apiClient.get('/reportes', { params, signal }),
                apiClient.get<{ id: number; venceEn: string }[]>('/reportes/turbo-destacadas', { timeout: 10000 })
                    .catch(() => null),
            ]);
            if (signal.aborted) return;
            setAlertasTurbo(turbo?.data.filter(alerta => Date.parse(alerta.venceEn) > Date.now()) ?? []);
            const datos = respuesta.data?.datos ?? [];

            setReportes(datos);
        } catch (err: any) {
            if (silencioso || signal.aborted) return;
            console.error('Error cargando reportes:', err);
            setError(
                err.response?.data?.message ||
                'No fue posible cargar los reportes en este momento.'
            );
        } finally {
            if (!silencioso && !signal.aborted) setCargando(false);
        }
    }, [busqueda, filtroEspecie, filtroEstado, filtroMunicipio, router]);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
            void cargarReportes(controller.signal);
        }, 300);

        const actualizacion = window.setInterval(() => void cargarReportes(controller.signal, true), 15000);
        return () => {
            controller.abort();
            clearTimeout(timer);
            window.clearInterval(actualizacion);
        };
    }, [cargarReportes]);

    useEffect(() => {
        if (!alertasTurbo.length) return;
        const proximo = Math.min(...alertasTurbo.map(alerta => Date.parse(alerta.venceEn)));
        const timer = window.setTimeout(() => {
            setAlertasTurbo(actuales => actuales.filter(alerta => Date.parse(alerta.venceEn) > Date.now()));
        }, Math.max(0, proximo - Date.now()));
        return () => window.clearTimeout(timer);
    }, [alertasTurbo]);

    const turboConfirmadas = new Set(alertasTurbo
        .filter(alerta => Date.parse(alerta.venceEn) > Date.now())
        .map(alerta => alerta.id));

    const handleResetFiltros = () => {
        setBusqueda('');
        setFiltroEspecie('todas');
        setFiltroEstado('todos');
        setFiltroMunicipio('todos');
    };

    const handleVerReporte = (id: string | number) => {
        router.push(`/reportes/${id}`);
    };

    return (
        <main className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
            <div className="max-w-6xl mx-auto space-y-6">

                {/* Encabezado y botón para publicar reporte */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-full">
                            Feed en Vivo • Mascotas Perdidas y Encontradas
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-2">
                            Reportes en la Comunidad
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                            Explora las alertas activas con ubicación confirmada en Medellín y el Valle de Aburrá.
                        </p>
                    </div>

                    <BotonReportarProtegido
                        permitirOtrosRoles
                        className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-2xl shadow-sm transition-all shrink-0"
                    >
                        <PlusCircle className="w-4 h-4" /> Reportar Mascota
                    </BotonReportarProtegido>
                </div>

                {/* Módulo de Filtros */}
                <FiltrosReportes
                    busqueda={busqueda}
                    setBusqueda={setBusqueda}
                    filtroEspecie={filtroEspecie}
                    setFiltroEspecie={setFiltroEspecie}
                    filtroEstado={filtroEstado}
                    setFiltroEstado={setFiltroEstado}
                    filtroMunicipio={filtroMunicipio}
                    setFiltroMunicipio={setFiltroMunicipio}
                    totalResultados={reportes.length}
                    onReset={handleResetFiltros}
                />

                {/* Estado de Carga */}
                {cargando && (
                    <div className="py-20 flex flex-col items-center justify-center space-y-3">
                        <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
                        <p className="text-xs font-semibold text-slate-500">Cargando reportes comunitarios...</p>
                    </div>
                )}

                {/* Error */}
                {!cargando && error && (
                    <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold text-center">
                        {error}
                    </div>
                )}

                {/* Listado / Grid de Tarjetas */}
                {!cargando && !error && reportes.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {reportes.map((mascota) => (
                            mascota.esTurbo && turboConfirmadas.has(Number(mascota.id)) ? <TarjetaAlertaTurbo key={mascota.id} mascota={mascota} /> : <TarjetaReporte
                                key={mascota.id}
                                mascota={mascota}
                                onVerReporte={() => handleVerReporte(mascota.id)}
                            />
                        ))}
                    </div>
                )}

                {/* Lista vacía */}
                {!cargando && !error && reportes.length === 0 && (
                    <div className="bg-white rounded-3xl p-12 text-center border border-slate-200/80 space-y-3 shadow-sm">
                        <Sparkles className="w-8 h-8 text-slate-300 mx-auto" />
                        <h3 className="text-base font-bold text-slate-700">No se encontraron mascotas con esos criterios</h3>
                        <p className="text-xs text-slate-400">Prueba cambiando las palabras clave o limpiando los filtros de búsqueda.</p>
                        <button
                            onClick={handleResetFiltros}
                            className="text-xs font-bold text-emerald-600 hover:underline"
                        >
                            Restablecer todos los filtros
                        </button>
                    </div>
                )}



            </div>
        </main>
    );
}
