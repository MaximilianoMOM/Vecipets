import { isAxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';


export type ReportePortada = {
    id: number;
    nombre: string;
    tipo: 'PERDIDA' | 'HALLAZGO';
    especie: string;
    raza?: string | null;
    imagenUrl: string;
    barrioSector: string;
    ciudad?: string | null;
    recompensa?: string | null;
    descripcion: string;
    fechaEvento?: string;
    creadoEn: string;
    estado: string;
    estadoAprobacion: string;
    esTurbo: boolean;
};

type AlertaDestacada = { id: number; venceEn: string };
type PaginaReportes = { datos: ReportePortada[]; totalPaginas: number };

function esPublicoAprobado(reporte: ReportePortada) {
    return reporte.estado === 'PUBLICO' && reporte.estadoAprobacion === 'APROBADO';
}

export async function consultarReportesNormales(signal: AbortSignal) {
    const reportes = new Map<number, ReportePortada>();
    for (let pagina = 1; ; pagina++) {
        const { data } = await apiClient.get<PaginaReportes>('/reportes', {
            params: { pagina, limite: 50 },
            signal,
            timeout: 10000,
        });
        for (const reporte of data.datos) {
            if (esPublicoAprobado(reporte) && reporte.esTurbo === false) reportes.set(reporte.id, reporte);
            if (reportes.size === 3) return [...reportes.values()];
        }
        if (pagina >= data.totalPaginas) return [...reportes.values()];
    }
}

export async function consultarAlertasDestacadas(signal: AbortSignal) {
    const opciones = { signal, timeout: 10000 };
    const { data } = await apiClient.get<AlertaDestacada[]>('/reportes/turbo-destacadas', opciones);
    const alertas = await Promise.all(data.map(async alerta => {
        if (!(Date.parse(alerta.venceEn) > Date.now())) return null;
        try {
            const { data: reporte } = await apiClient.get<ReportePortada>(`/reportes/${alerta.id}`, opciones);
            return reporte.id === alerta.id && reporte.tipo === 'PERDIDA' && esPublicoAprobado(reporte) && reporte.esTurbo === true
                ? { ...reporte, venceEn: alerta.venceEn }
                : null;
        } catch (error) {
            if (isAxiosError(error) && [403, 404].includes(error.response?.status ?? 0)) return null;
            throw error;
        }
    }));
    return alertas.filter(alerta => alerta !== null);
}

export function useReportesPortada<T>(consultar: (signal: AbortSignal) => Promise<T>) {
    const [resultado, setResultado] = useState<{ datos?: T; estado: 'cargando' | 'listo' | 'error' }>({ estado: 'cargando' });

    useEffect(() => {
        const controller = new AbortController();
        let consultando = false;

        async function actualizar() {
            if (consultando) return;
            consultando = true;
            try {
                const data = await consultar(controller.signal);
                if (!controller.signal.aborted) setResultado({ datos: data, estado: 'listo' });
            } catch {
                if (!controller.signal.aborted) setResultado({ estado: 'error' });
            } finally {
                consultando = false;
            }
        }

        void actualizar();
        const intervalo = window.setInterval(actualizar, 15000);
        window.addEventListener('focus', actualizar);
        return () => {
            controller.abort();
            window.clearInterval(intervalo);
            window.removeEventListener('focus', actualizar);
        };
    }, [consultar]);

    return resultado;
}
