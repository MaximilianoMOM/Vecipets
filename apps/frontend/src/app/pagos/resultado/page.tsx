'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import axios from 'axios';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock3, Zap } from 'lucide-react';
import { apiClient } from '@/lib/api-client';

const estadosWompi = {
    PENDING: 'pendiente',
    APPROVED: 'aprobado',
    DECLINED: 'rechazado',
    VOIDED: 'anulado',
    EXPIRED: 'expirado',
    ERROR: 'errorPago',
} as const;

type EstadoPago = typeof estadosWompi[keyof typeof estadosWompi];

type Resultado = {
    estado: EstadoPago | 'cargando' | 'sinIdentificador' | 'inexistente' | 'sinSesion' | 'conexion';
    alertaTurbo?: { activa: boolean; pendienteModeracion: boolean } | null;
};

const textos: Record<Resultado['estado'], { titulo: string; detalle: string }> = {
    aprobado: { titulo: 'Pago aprobado', detalle: 'Recibimos la confirmación del pago.' },
    pendiente: { titulo: 'Pago pendiente', detalle: 'Wompi todavía está procesando el pago. Puedes consultar de nuevo más tarde.' },
    rechazado: { titulo: 'Pago rechazado', detalle: 'Wompi rechazó la transacción.' },
    anulado: { titulo: 'Pago anulado', detalle: 'Wompi anuló la transacción.' },
    expirado: { titulo: 'Pago expirado', detalle: 'Venció el plazo para completar esta transacción.' },
    errorPago: { titulo: 'Error en el pago', detalle: 'Wompi informó un error al procesar la transacción.' },
    cargando: { titulo: 'Consultando el pago', detalle: 'Estamos verificando el estado con Wompi.' },
    sinIdentificador: { titulo: 'Falta el identificador', detalle: 'Abre el enlace de retorno proporcionado por Wompi para consultar tu pago.' },
    inexistente: { titulo: 'Transacción no encontrada', detalle: 'Comprueba el enlace de retorno y que hayas ingresado con la cuenta con la que hiciste el pago.' },
    sinSesion: { titulo: 'Inicia sesión para consultar tu pago', detalle: 'Después de iniciar sesión, abre de nuevo el enlace de retorno de Wompi.' },
    conexion: { titulo: 'No pudimos consultar el pago', detalle: 'Vuelve a intentar la consulta para confirmar el estado de la transacción.' },
};

function Resumen({ resultado }: { resultado: Resultado }) {
    const { estado, alertaTurbo } = resultado;
    const { titulo, detalle } = textos[estado];
    const Icono = estado === 'aprobado'
        ? CheckCircle2
        : estado === 'pendiente' || estado === 'cargando' ? Clock3 : AlertCircle;
    const color = estado === 'aprobado' ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-700';

    return (
        <section className="bg-white rounded-3xl max-w-lg w-full p-8 shadow-xl border border-slate-100 text-center space-y-6">
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-inner ${color}`}>
                <Icono aria-hidden="true" className="w-9 h-9" />
            </div>
            <div role="status" aria-live="polite" className="space-y-2">
                <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-2xl text-xs font-black uppercase inline-flex items-center gap-1">
                    <Zap aria-hidden="true" className="w-3.5 h-3.5" /> Pasarela Wompi
                </span>
                <h1 className="text-2xl font-black text-slate-900">{titulo}</h1>
                <p className="text-sm text-slate-600">{detalle}</p>
                {estado === 'aprobado' && alertaTurbo && (
                    <p className="text-sm font-medium text-slate-700">
                        {alertaTurbo.activa
                            ? 'La Alerta Turbo de este reporte está activa.'
                            : alertaTurbo.pendienteModeracion
                                ? 'La Alerta Turbo se activará cuando se apruebe el reporte.'
                                : 'La Alerta Turbo de este reporte está inactiva.'}
                    </p>
                )}
            </div>
            {estado === 'sinSesion' && <Link className="text-indigo-700 underline" href="/login">Iniciar sesión</Link>}
            {estado === 'conexion' && (
                <button type="button" className="text-indigo-700 underline" onClick={() => window.location.reload()}>
                    Volver a consultar
                </button>
            )}
            <div className="pt-2 border-t border-slate-100">
                <Link href="/" className="inline-flex items-center justify-center gap-2 w-full rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-200">
                    <ArrowLeft aria-hidden="true" className="w-4 h-4" /> Regresar a la página principal
                </Link>
            </div>
        </section>
    );
}

function ConsultaPago({ id }: { id: string }) {
    const [resultado, setResultado] = useState<Resultado>({ estado: 'cargando' });

    useEffect(() => {
        const controller = new AbortController();
        async function consultar() {
            try {
                const { data } = await apiClient.post<{
                    intentoEstado?: keyof typeof estadosWompi;
                    alertaTurbo?: Resultado['alertaTurbo'];
                }>('/pagos/verificar-transaccion', { transactionId: id }, { signal: controller.signal, timeout: 20000 });
                if (controller.signal.aborted) return;

                const estado = data.intentoEstado && estadosWompi[data.intentoEstado];
                setResultado(estado ? { estado, alertaTurbo: data.alertaTurbo } : { estado: 'conexion' });
            } catch (error) {
                if (controller.signal.aborted) return;

                const status = axios.isAxiosError(error) ? error.response?.status : undefined;
                if (status === 401) setResultado({ estado: 'sinSesion' });
                else if (status === 404 || status === 403) setResultado({ estado: 'inexistente' });
                else setResultado({ estado: 'conexion' });
            }
        }

        void consultar();
        return () => controller.abort();
    }, [id]);

    return <Resumen resultado={resultado} />;
}

function ContenidoResultadoPago() {
    const id = useSearchParams().get('id')?.trim();
    return id ? <ConsultaPago key={id} id={id} /> : <Resumen resultado={{ estado: 'sinIdentificador' }} />;
}

export default function ResultadoPagoPage() {
    return (
        <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
            <Suspense fallback={<Resumen resultado={{ estado: 'cargando' }} />}>
                <ContenidoResultadoPago />
            </Suspense>
        </main>
    );
}
