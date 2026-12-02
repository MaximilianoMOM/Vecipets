'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Zap,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Eye,
  Check,
  AlertTriangle,
  FileText,
  User,
  CreditCard,
  MapPin,
  Loader2,
  RefreshCw,
  History,
} from 'lucide-react';
import apiClient from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { obtenerUrlImagen } from '@/lib/reporte-imagen';
import AccountLayout, { accountCard } from '../components/common/AccountLayout';
import UsuariosAdmin from './UsuariosAdmin';
import HistorialReportes from './HistorialReportes';

interface NotificacionAdmin {
  id: string;
  titulo: string;
  usuarioNombre: string;
  reporteId: number | null;
  reservaId?: number;
  monto: string;
  referencia: string;
  fechaPago: string;
  estado: string;
  enlaceReporte: string;
  leida: boolean;
  bandeja: 'PENDIENTE_TURBO' | 'GESTIONADA_TURBO' | 'OPERATIVA';
  creadoEn: string;
}

interface ReporteModeracion {
  id: number;
  nombre: string;
  tipo: string;
  especie: string;
  raza?: string;
  barrioSector: string;
  descripcion: string;
  estado: string;
  estadoAprobacion: string;
  esTurbo: boolean;
  creadoEn?: string;
  fechaEvento?: string;
  solicitudesTurbo?: { id: number; estadoPago: string }[];
  usuario?: {
    id: number;
    nombre: string;
    correo?: string;
  };
}

type DetalleTurbo = {
  reporte: ReporteModeracion & { imagenUrl: string; [campo: string]: unknown };
  pago: { estado: string; referencia: string; montoCentavos: number; moneda: string; transaccion: string | null };
  puedeConfirmar: boolean;
  versionReporte: string;
};

export default function AdminPage() {
    const { user, loading } = useAuth();

    return (
        <AccountLayout title={<span className="text-blue-600">Administración</span>} description="Gestiona las cuentas, los reportes y las notificaciones de VeciPets.">
            {loading ? (
                <p role="status" className={accountCard}>Cargando el panel…</p>
            ) : user?.rol === 'ADMINISTRADOR' ? (
                <>
                    <UsuariosAdmin />
                    <AdminDashboard />
                </>
            ) : (
                <section className={accountCard}>
                    <p>{user ? 'Esta página requiere permisos de administrador.' : 'Inicia sesión para acceder al panel.'}</p>
                    {!user && <Link href="/login" className="mt-3 inline-block font-bold text-blue-700 hover:underline">Iniciar sesión</Link>}
                </section>
            )}
        </AccountLayout>
    );
}

function AdminDashboard() {
  const [tabActiva, setTabActiva] = useState<'notificaciones' | 'moderacion' | 'historial'>('notificaciones');
  const [vistaAvisos, setVistaAvisos] = useState<'PENDIENTE_TURBO' | 'OPERATIVA'>('PENDIENTE_TURBO');
  const [revisionHistorial, setRevisionHistorial] = useState(0);

  // Estado Notificaciones Turbo
  const [notificaciones, setNotificaciones] = useState<NotificacionAdmin[]>([]);
  const [avisoTurbo, setAvisoTurbo] = useState<NotificacionAdmin | null>(null);
  const [detalleTurbo, setDetalleTurbo] = useState<DetalleTurbo | null>(null);
  const [revisoPago, setRevisoPago] = useState(false);
  const [revisoReporte, setRevisoReporte] = useState(false);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [publicandoTurbo, setPublicandoTurbo] = useState(false);
  const [resultadoTurbo, setResultadoTurbo] = useState<{ error: boolean; mensaje: string } | null>(null);
  const dialogoTurbo = useRef<HTMLDialogElement>(null);
  const publicacionEnCurso = useRef(false);

  useEffect(() => {
    const dialogo = dialogoTurbo.current;
    if (!dialogo || (!cargandoDetalle && !publicandoTurbo)) return;
    const impedirCierre = (event: Event) => event.preventDefault();
    dialogo.addEventListener('cancel', impedirCierre);
    return () => dialogo.removeEventListener('cancel', impedirCierre);
  }, [cargandoDetalle, publicandoTurbo]);
  const [cargandoNotif, setCargandoNotif] = useState(false);
  const [errorNotif, setErrorNotif] = useState<string | null>(null);

  // Estado Moderación de Reportes
  const [reportes, setReportes] = useState<ReporteModeracion[]>([]);
  const [cargandoReportes, setCargandoReportes] = useState(false);

  // Cargar notificaciones informativas del admin
  const cargarNotificaciones = useCallback(async () => {
    setCargandoNotif(true);
    setErrorNotif(null);
    try {
      const res = await apiClient.get('/admin/notificaciones');
      setNotificaciones(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      console.error('Error al cargar notificaciones de admin:', err);
      setErrorNotif(err.response?.data?.message || 'No fue posible cargar las notificaciones.');
    } finally {
      setCargandoNotif(false);
    }
  }, []);

  // Cargar reportes para moderación posterior
  const cargarReportes = useCallback(async () => {
    setCargandoReportes(true);
    try {
      const res = await apiClient.get('/reportes/moderacion', { params: { soloPendientes: true } });
      const datos = res.data?.datos ?? res.data ?? [];
      setReportes(Array.isArray(datos) ? datos : []);
    } catch (err) {
      console.error('Error al cargar reportes:', err);
    } finally {
      setCargandoReportes(false);
    }
  }, []);

  useEffect(() => {
    void cargarNotificaciones();
    void cargarReportes();
  }, [cargarNotificaciones, cargarReportes]);

  const actualizarVistas = async () => {
    setRevisionHistorial(valor => valor + 1);
    await Promise.all([cargarNotificaciones(), cargarReportes()]);
  };

  const rutaTurbo = (id: string) => `/reportes/moderacion/notificaciones/${encodeURIComponent(id)}/turbo`;

  async function revisarTurbo(aviso: NotificacionAdmin, mensajeRevision?: string) {
    setAvisoTurbo(aviso);
    setDetalleTurbo(null);
    setRevisoPago(false);
    setRevisoReporte(false);
    setResultadoTurbo(mensajeRevision ? { error: true, mensaje: mensajeRevision } : null);
    setCargandoDetalle(true);
    if (dialogoTurbo.current && !dialogoTurbo.current.open) dialogoTurbo.current.showModal();
    try {
      const { data } = await apiClient.get<DetalleTurbo>(rutaTurbo(aviso.id));
      setDetalleTurbo(data);
    } catch {
      setResultadoTurbo({ error: true, mensaje: mensajeRevision || 'No se pudo cargar el reporte y el pago. Vuelve a intentarlo.' });
    } finally {
      setCargandoDetalle(false);
    }
  }

  async function confirmarTurbo() {
    if (!avisoTurbo || !detalleTurbo?.puedeConfirmar || !revisoPago || !revisoReporte || publicacionEnCurso.current) return;
    publicacionEnCurso.current = true;
    setPublicandoTurbo(true);
    setResultadoTurbo(null);
    try {
      const { data } = await apiClient.patch<{ reporteId: number; leida: boolean }>(rutaTurbo(avisoTurbo.id), {
        versionReporte: detalleTurbo.versionReporte,
      });
      setDetalleTurbo({
        ...detalleTurbo,
        puedeConfirmar: false,
        reporte: { ...detalleTurbo.reporte, estado: 'PUBLICO', estadoAprobacion: 'APROBADO', esTurbo: true },
      });
      setResultadoTurbo(data.leida
        ? { error: false, mensaje: '¡Alerta Turbo publicada exitosamente! El reporte ha sido aprobado, la alerta Turbo está activa y la notificación se ha marcado como leída.' }
        : { error: true, mensaje: 'La alerta se publicó, pero la notificación sigue pendiente de lectura.' });
      await actualizarVistas();
    } catch (error: any) {
      const respuesta = error.response?.data;
      if (respuesta?.code === 'REPORTE_MODIFICADO') await revisarTurbo(avisoTurbo, respuesta.message);
      else setResultadoTurbo({ error: true, mensaje: respuesta?.message || 'No se pudo confirmar el resultado. Puedes reintentar sin duplicar la activación.' });
    } finally {
      publicacionEnCurso.current = false;
      setPublicandoTurbo(false);
    }
  }

  // Marcar notificación como leída
  const handleMarcarLeida = async (id: string) => {
    try {
      await apiClient.patch(`/admin/notificaciones/${id}/leida`);
      setNotificaciones((prev) =>
        prev.map((n) => (n.id === id ? { ...n, leida: true } : n))
      );
    } catch (err) {
      console.error('Error al marcar notificación como leída:', err);
    }
  };

  const [errorModeracion, setErrorModeracion] = useState<string | null>(null);

  const ejecutarAccion = async (ruta: string, datos?: object) => {
    setErrorModeracion(null);
    try {
      await apiClient.patch(ruta, datos);
      await actualizarVistas();
    } catch (error: any) {
      setErrorModeracion(error.response?.data?.message || 'No se pudo completar la acción.');
    }
  };

  const retirarReporte = (id: number) => {
    if (window.confirm('¿Retirar este reporte de las vistas públicas?')) {
      void ejecutarAccion(`/reportes/${id}/retirar`);
    }
  };

  const avisosVisibles = notificaciones.filter(aviso => aviso.bandeja === vistaAvisos);
  const noLeidasCount = notificaciones.filter(aviso => aviso.bandeja !== 'GESTIONADA_TURBO' && !aviso.leida).length;

  return (
    <div className="space-y-6">
      <div className="space-y-6">

        {/* Cabecera del Panel */}
        <div className="flex flex-col md:flex-row md:items-center justify-between bg-white p-6 rounded-3xl shadow-sm border border-slate-200 gap-4">
          <div>
            <span className="text-[11px] font-black tracking-widest text-emerald-700 uppercase bg-emerald-50 px-3 py-1 rounded-full border border-emerald-100">
              Panel Administrativo • VeciPets 🛡️
            </span>
            <h2 className="text-2xl font-black text-slate-900 mt-2">
              Centro de Gestión y Notificaciones
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supervisión informativa de pagos Turbo y moderación de contenido comunitario.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void actualizarVistas()}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition flex items-center gap-1.5"
              title="Actualizar datos"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <Link
              href="/mapa"
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition text-center shadow-sm"
            >
              Ver Mapa en Vivo 🗺️
            </Link>
          </div>
        </div>

        <dialog ref={dialogoTurbo} aria-labelledby="detalle-pago-turbo"
          className="fixed inset-0 !m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-900/50 sm:p-6">
          <h2 id="detalle-pago-turbo" className="text-lg font-black">Revisar pago y reporte Turbo</h2>
          {cargandoDetalle && <p role="status" className="mt-4 flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Cargando detalle…</p>}
          {detalleTurbo && (
            <div className="mt-4 space-y-4 text-sm">
              <section aria-label="Datos del pago" className="space-y-1 rounded-xl border border-slate-200 p-3 break-words">
                <h3 className="font-bold">Pago de Alerta Turbo</h3>
                <p><strong>Estado registrado:</strong> {detalleTurbo.pago.estado}</p>
                <p><strong>Importe:</strong> {new Intl.NumberFormat('es-CO', { style: 'currency', currency: detalleTurbo.pago.moneda }).format(detalleTurbo.pago.montoCentavos / 100)}</p>
                <p><strong>Referencia:</strong> {detalleTurbo.pago.referencia}</p>
                <p><strong>Transacción Wompi:</strong> {detalleTurbo.pago.transaccion ?? 'Sin confirmar'}</p>
                <p><strong>Fecha del aviso:</strong> {avisoTurbo && new Date(avisoTurbo.fechaPago).toLocaleString('es-CO')}</p>
              </section>
              <section aria-label="Contenido del reporte" className="space-y-2 break-words rounded-xl border border-slate-200 p-3">
                <h3 className="font-bold">#{detalleTurbo.reporte.id} · {detalleTurbo.reporte.nombre}</h3>
                {detalleTurbo.reporte.imagenUrl && <img src={obtenerUrlImagen(detalleTurbo.reporte.imagenUrl)} alt={detalleTurbo.reporte.nombre} className="max-h-60 w-full rounded-lg bg-slate-50 object-contain" />}
                <p className="whitespace-pre-wrap">{detalleTurbo.reporte.descripcion}</p>
                <dl className="grid gap-2 sm:grid-cols-2">
                  {[
                    ['tipo', 'Tipo'], ['especie', 'Especie'], ['raza', 'Raza'], ['color', 'Color'], ['tamano', 'Tamaño'],
                    ['sexo', 'Sexo'], ['edad', 'Edad'], ['fechaEvento', 'Fecha del suceso'], ['barrioSector', 'Barrio'],
                    ['departamento', 'Departamento'], ['ciudad', 'Ciudad'], ['direccion', 'Dirección'], ['referencia', 'Referencia de ubicación'],
                    ['latitud', 'Latitud'], ['longitud', 'Longitud'], ['recompensa', 'Recompensa'], ['estado', 'Estado del reporte'],
                  ].map(([campo, etiqueta]) => {
                    const valor = detalleTurbo.reporte[campo];
                    return valor != null && valor !== '' && <div key={campo}><dt className="font-semibold">{etiqueta}</dt><dd>{String(valor)}</dd></div>;
                  })}
                </dl>
              </section>
              {detalleTurbo.puedeConfirmar ? (
                <fieldset disabled={publicandoTurbo} className="space-y-1">
                  <legend className="font-bold">Confirmación de revisión</legend>
                  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={revisoPago} onChange={event => setRevisoPago(event.target.checked)} /> He verificado los datos del pago.</label>
                  <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={revisoReporte} onChange={event => setRevisoReporte(event.target.checked)} /> He revisado el contenido del reporte.</label>
                </fieldset>
              ) : !resultadoTurbo && <p className="text-slate-600">El estado actual del pago o del reporte no permite realizar esta aprobación.</p>}
            </div>
          )}
          {resultadoTurbo && <p role={resultadoTurbo.error ? 'alert' : 'status'} className={`mt-4 rounded-xl p-3 text-sm font-semibold ${resultadoTurbo.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>{resultadoTurbo.mensaje}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" disabled={cargandoDetalle || publicandoTurbo} onClick={() => dialogoTurbo.current?.close()} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-bold disabled:opacity-50">Cerrar</button>
            {detalleTurbo?.puedeConfirmar && <button type="button" disabled={!revisoPago || !revisoReporte || publicandoTurbo} onClick={() => void confirmarTurbo()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
              {publicandoTurbo && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {publicandoTurbo ? 'Verificando y publicando…' : 'Confirmar pago y publicar'}
            </button>}
          </div>
        </dialog>

        {/* Pestañas de Navegación */}
        <nav aria-label="Gestión de reportes" className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:grid-cols-3">
          <button
            type="button" aria-pressed={tabActiva === 'notificaciones'}
            onClick={() => setTabActiva('notificaciones')}
            className={`flex-1 py-3 text-xs font-extrabold rounded-xl transition flex items-center justify-center gap-2 ${
              tabActiva === 'notificaciones'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Zap className="w-4 h-4 shrink-0 fill-current" />
            Notificaciones Alerta Turbo
            {noLeidasCount > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                tabActiva === 'notificaciones'
                  ? 'bg-white text-amber-600'
                  : 'bg-amber-100 text-amber-800'
              }`}>
                {noLeidasCount} {noLeidasCount === 1 ? 'nueva' : 'nuevas'}
              </span>
            )}
          </button>
          <button
            type="button" aria-pressed={tabActiva === 'moderacion'}
            onClick={() => setTabActiva('moderacion')}
            className={`flex-1 py-3 text-xs font-extrabold rounded-xl transition flex items-center justify-center gap-2 ${
              tabActiva === 'moderacion'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            Moderación de Reportes Comunitarios
          </button>
          <button type="button" aria-pressed={tabActiva === 'historial'} onClick={() => setTabActiva('historial')}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-2 py-3 text-xs font-extrabold transition ${tabActiva === 'historial' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}>
            <History aria-hidden="true" className="h-4 w-4 shrink-0" /> Historial de reportes
          </button>
        </nav>

        {/* TAB 1: NOTIFICACIONES ALERTA TURBO */}
        {tabActiva === 'notificaciones' && (
          <div className="space-y-4">
            {/* Banner Informativo */}
            <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
              <Zap className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 fill-amber-500" />
              <div>
                <p className="font-bold">Notificaciones administrativas</p>
                <p className="text-amber-800 mt-0.5">
                  Revisa el pago y el contenido del reporte para publicar la Alerta Turbo desde su notificación.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2" aria-label="Bandejas de notificaciones">
              {([['PENDIENTE_TURBO', 'Solicitudes Turbo pendientes'], ['OPERATIVA', 'Avisos operativos']] as const).map(([vista, etiqueta]) => (
                <button key={vista} type="button" aria-pressed={vistaAvisos === vista} onClick={() => setVistaAvisos(vista)}
                  className={`min-h-11 rounded-xl border px-3 text-xs font-bold ${vistaAvisos === vista ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                  {etiqueta} ({notificaciones.filter(aviso => aviso.bandeja === vista).length})
                </button>
              ))}
            </div>

            {/* Listado de Notificaciones */}
            {cargandoNotif ? (
              <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
                <Loader2 className="w-8 h-8 text-amber-500 animate-spin mx-auto" />
                <p className="text-xs font-bold text-slate-600">Cargando notificaciones...</p>
              </div>
            ) : errorNotif ? (
              <div className="bg-rose-50 border border-rose-200 p-4 rounded-2xl text-xs font-semibold text-rose-800 text-center">
                {errorNotif}
              </div>
            ) : avisosVisibles.length === 0 ? (
              <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
                <p className="text-3xl">⚡</p>
                <p className="text-sm font-bold text-slate-800">{vistaAvisos === 'PENDIENTE_TURBO' ? 'No hay solicitudes Turbo pendientes' : 'No hay avisos operativos'}</p>
              </div>
            ) : (
              avisosVisibles.map((notif) => (
                <div
                  key={notif.id}
                  className={`p-6 rounded-3xl border transition-all ${
                    notif.leida
                      ? 'bg-white border-slate-200 opacity-80'
                      : 'bg-white border-amber-300 shadow-md ring-1 ring-amber-100'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0 space-y-3 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 bg-amber-100 text-amber-900 text-[10px] font-black rounded-full flex items-center gap-1">
                          <Zap className="w-3 h-3 fill-amber-700" /> {notif.titulo}
                        </span>
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-black rounded-full">
                          Estado: {notif.estado}
                        </span>
                        {notif.leida ? (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-500 text-[10px] font-bold rounded-full">
                            Leída
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-rose-100 text-rose-700 text-[10px] font-black rounded-full animate-pulse">
                            Nueva
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {new Date(notif.fechaPago).toLocaleString('es-CO', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>

                      {/* Detalles Requeridos */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs pt-1">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span><strong>Usuario:</strong> {notif.usuarioNombre}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          {notif.reservaId ? (
                            <span><strong>Reserva ID:</strong> #{notif.reservaId}</span>
                          ) : notif.reporteId ? (
                            <span><strong>Reporte ID:</strong> #{notif.reporteId}</span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
                          <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                          <span><strong>Monto:</strong> {notif.monto}</span>
                        </div>
                        <div className="sm:col-span-2 md:col-span-3 flex items-center gap-1.5 text-slate-500 font-mono text-[11px] break-all">
                          <span><strong>Referencia:</strong> {notif.referencia}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
                      {notif.titulo === 'Nuevo pago de Alerta Turbo' && !!notif.reporteId && !notif.reservaId && (
                        <button type="button" onClick={() => void revisarTurbo(notif)} className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700">
                          Revisar pago y reporte
                        </button>
                      )}
                      <Link
                        href={notif.enlaceReporte}
                        className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" /> {notif.reservaId ? "Ver jornadas" : "Ver reporte"}
                      </Link>

                      {!notif.leida && (
                        <button
                          onClick={() => handleMarcarLeida(notif.id)}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" /> Marcar como leída
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: MODERACIÓN POSTERIOR DE REPORTES */}
        {tabActiva === 'moderacion' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h3 className="pt-2 text-sm font-black text-slate-900">Pendientes ({reportes.length})</h3>
              <details className="max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
                <summary className="cursor-pointer font-bold text-slate-700">Retirar un reporte público</summary>
                <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={event => {
                  event.preventDefault();
                  const id = Number(new FormData(event.currentTarget).get('reporteId'));
                  if (Number.isSafeInteger(id) && id > 0) retirarReporte(id);
                }}>
                  <label className="text-xs font-semibold">ID del reporte
                    <input name="reporteId" type="number" min={1} required className="mt-1 block min-h-11 w-36 rounded-xl border border-slate-200 px-3 text-sm" />
                  </label>
                  <button type="submit" className="min-h-11 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700">Retirar</button>
                </form>
              </details>
            </div>

            {/* Listado de Reportes */}
            {errorModeracion && <p role="alert" className="mb-3 text-xs text-rose-700">{errorModeracion}</p>}
            {cargandoReportes ? (
              <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
                <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mx-auto" />
                <p className="text-xs font-bold text-slate-600">Cargando reportes...</p>
              </div>
            ) : reportes.length === 0 ? (
              <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
                <p className="text-3xl">📭</p>
                <p className="text-sm font-bold text-slate-800">No hay reportes en esta sección</p>
              </div>
            ) : (
              reportes.map((reporte) => (
                <div
                  key={reporte.id}
                  className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5 break-words">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                        reporte.tipo === 'PERDIDA' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {reporte.tipo}
                      </span>
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase bg-slate-100 text-slate-700">
                        {reporte.especie} {reporte.raza ? `• ${reporte.raza}` : ''}
                      </span>
                      {reporte.esTurbo && (
                        <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-400 text-amber-950 flex items-center gap-1">
                          <Zap className="w-3 h-3 fill-amber-950" /> Turbo
                        </span>
                      )}
                      <span className="text-xs text-slate-400">ID: #{reporte.id}</span>
                    </div>

                    <h3 className="font-black text-slate-900 text-base">{reporte.nombre}</h3>
                    <p className="text-xs text-slate-600 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" /> {reporte.barrioSector}
                    </p>
                    <p className="text-xs text-slate-500 line-clamp-1">{reporte.descripcion}</p>
                  </div>

                  {/* Acciones de Moderación para Reportes Regulares */}
                  <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-1/2 md:justify-end">
                    <Link
                      href={`/reportes/${reporte.id}`}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> Ver Detalle
                    </Link>

                    {reporte.estado === 'PUBLICO' && (
                      <button
                        type="button"
                        onClick={() => retirarReporte(reporte.id)}
                        className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl transition"
                      >
                        Retirar
                      </button>
                    )}
                    {reporte.solicitudesTurbo?.map(solicitud => (
                      <div key={solicitud.id} className="flex w-full min-w-0 flex-wrap items-center gap-2 md:justify-end">
                        <span className="text-xs text-slate-500">Turbo · {solicitud.estadoPago === 'APROBADO' ? 'Pago confirmado' : 'Pago pendiente'}</span>
                        {(['APROBADO', 'RECHAZADO'] as const).map(decision => (
                          <button key={decision} type="button"
                            className={decision === 'APROBADO'
                              ? 'px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition'
                              : 'px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl transition'}
                            onClick={() => void ejecutarAccion(`/reportes/${reporte.id}/turbo/${solicitud.id}/moderacion`, { estadoAprobacion: decision })}
                          >
                            {decision === 'APROBADO' ? 'Aprobar Turbo' : 'Rechazar Turbo'}
                          </button>
                        ))}
                      </div>
                    ))}
                    {reporte.estado === 'PENDIENTE' && reporte.estadoAprobacion === 'PENDIENTE' && (
                      <>
                        <button
                          onClick={() => void ejecutarAccion(`/reportes/${reporte.id}`, { estadoAprobacion: 'RECHAZADO' })}
                          className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl transition"
                        >
                          Rechazar
                        </button>
                        <button
                          onClick={() => void ejecutarAccion(`/reportes/${reporte.id}`, { estadoAprobacion: 'APROBADO' })}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-sm"
                        >
                          Aprobar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tabActiva === 'historial' && <HistorialReportes revision={revisionHistorial} />}

      </div>
    </div>
  );
}
