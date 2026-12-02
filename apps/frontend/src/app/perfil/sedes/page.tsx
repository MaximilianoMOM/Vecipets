'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { SeleccionMapa } from '../../components/map/MapaInteractivo';
import { isAxiosError } from 'axios';
import { AlertCircle, Building2, CheckCircle2, Crosshair, Loader2, MapPin, Pencil, Plus, Save, Search } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { locate, ubicarSede, validCoordinates } from '@/lib/geocoding';
import { buscarDireccion, comprobarPunto, dentroDelArea, municipioValleDeAburra, type ResultadoUbicacion } from '@/lib/ubicacion-reporte';
import { useAuth } from '@/lib/auth-context';
import { useListaPerfil } from '@/lib/use-lista-perfil';
import type { Aliado } from '../../clinicas/components/TarjetaAliado';
import AccountLayout, { accountCard, accountPrimary, accountSecondary } from '../../components/common/AccountLayout';

const MapaInteractivo = dynamic(() => import('../../components/map/MapaInteractivo'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-100">
      <p className="text-xs text-slate-500 font-medium animate-pulse">Cargando mapa interactivo...</p>
    </div>
  ),
});

async function buscarEnMapa(texto: string, signal: AbortSignal): Promise<ResultadoUbicacion[]> {
  const partes = texto.split(',').map((parte) => parte.trim()).filter(Boolean);
  const indiceMunicipio = partes.findIndex((parte, indice) => indice > 0 && municipioValleDeAburra(parte));
  const municipio = indiceMunicipio > 0 ? municipioValleDeAburra(partes[indiceMunicipio]) : undefined;
  if (municipio || partes.length === 1) {
    return buscarDireccion(
      municipio ? partes.slice(1, indiceMunicipio).join(', ') : '',
      partes[0],
      municipio ?? 'Medellín',
      signal,
    );
  }
  const punto = await ubicarSede(texto, signal);
  return punto ? [{
    ...punto, etiqueta: texto, municipio: '', barrio: '', direccion: texto, numeroRegistrado: true,
  }] : [];
}

const campos = [
  { name: 'nombre', label: 'Nombre público', minLength: 2, maxLength: 100 },
  { name: 'horario', label: 'Horario de atención', minLength: 2, maxLength: 140 },
  { name: 'telefono', label: 'Teléfono público, sin espacios', type: 'tel', pattern: '\\+?[0-9]{7,15}' },
];

const input = 'mt-1.5 block min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-base font-normal text-slate-900 transition-colors hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:opacity-60 sm:text-sm';

const etiquetaCampo = 'block min-w-0 text-sm font-semibold leading-5 text-slate-700';

const focoBoton = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50';

export default function MisSedesPage() {
  const { user, loading } = useAuth();
  const puedeGestionar = user?.rol === 'VETERINARIA' || user?.rol === 'REFUGIO';
  const { datos, error, setResultado } = useListaPerfil<Aliado>('/sedes/mias', puedeGestionar ? user.id : undefined);
  const [editando, setEditando] = useState<{ usuarioId: number; sede: Aliado }>();
  const [seleccion, setSeleccion] = useState<{ usuarioId: number; sedeId?: number; punto: SeleccionMapa }>();
  const [direccionModificada, setDireccionModificada] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [mensajeUbicacion, setMensajeUbicacion] = useState('');
  const [resultados, setResultados] = useState<ResultadoUbicacion[]>([]);
  const campoDireccion = useRef<HTMLInputElement>(null);
  const busqueda = useRef<AbortController | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [errorGuardado, setErrorGuardado] = useState('');
  const sede = editando?.usuarioId === user?.id ? editando?.sede : undefined;

  const puntoElegido = seleccion && seleccion.usuarioId === user?.id && seleccion.sedeId === sede?.id
    ? seleccion.punto
    : undefined;
  const puntoGuardado = sede?.latitud != null && sede.longitud != null
    ? { lat: sede.latitud, lng: sede.longitud }
    : undefined;
  const puntoMapa = puntoElegido ?? (direccionModificada ? undefined : puntoGuardado);

  function cancelarBusqueda() {
    busqueda.current?.abort();
    busqueda.current = null;
    setBuscando(false);
    setMensajeUbicacion('');
    setResultados([]);
  }

  function limpiarUbicacion() {
    cancelarBusqueda();
    setSeleccion(undefined);
    setDireccionModificada(false);
  }

  async function consultarUbicacion(consulta: (signal: AbortSignal) => Promise<void>) {
    cancelarBusqueda();
    const solicitud = new AbortController();
    busqueda.current = solicitud;
    setBuscando(true);
    try {
      await consulta(AbortSignal.any([solicitud.signal, AbortSignal.timeout(8000)]));
    } catch (error) {
      if (!solicitud.signal.aborted) {
        setMensajeUbicacion(error instanceof Error ? error.message : 'No se pudo comprobar la ubicación.');
      }
    } finally {
      if (busqueda.current === solicitud) {
        busqueda.current = null;
        setBuscando(false);
      }
    }
  }

  function buscarUbicacionEnMapa() {
    const texto = campoDireccion.current?.value.trim();
    if (busqueda.current) return;
    if (!texto) {
      setMensajeUbicacion('Escribe la dirección para buscar.');
      return;
    }
    void consultarUbicacion(async (signal) => {
      const coincidencias = await buscarEnMapa(texto, signal);
      signal.throwIfAborted();
      setResultados(coincidencias);
      setMensajeUbicacion(coincidencias.length
        ? 'Selecciona una coincidencia y comprueba el punto en el mapa.'
        : 'No se encontró esa dirección. Revisa los datos o marca el punto en el mapa.');
    });
  }

  function seleccionarPunto(punto: SeleccionMapa, municipio?: string) {
    if (!user || !validCoordinates(punto)) return;
    setSeleccion({ usuarioId: user.id, sedeId: sede?.id, punto });
    setResultados([]);
    setMensajeUbicacion(municipio
      ? `Punto seleccionado en ${municipio}. Puedes ajustarlo en el mapa.`
      : 'Punto seleccionado. Puedes ajustarlo en el mapa.');
  }

  async function verificarPunto({ lat, lng }: SeleccionMapa, signal: AbortSignal) {
    const punto = { lat, lng: ((lng + 180) % 360 + 360) % 360 - 180 };
    seleccionarPunto(punto);
    if (dentroDelArea(punto)) {
      const resultado = await comprobarPunto(punto, signal).catch(() => null);
      if (!signal.aborted && resultado) seleccionarPunto(punto, resultado.municipio);
    }
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!puedeGestionar || !datos || busqueda.current) return;
    const form = event.currentTarget;
    const campos = new FormData(form);
    const contenido = {
      nombre: campos.get('nombre'),
      direccion: campos.get('direccion'),
      horario: campos.get('horario'),
      telefono: campos.get('telefono'),
      tipo: user.rol === 'REFUGIO' ? 'REFUGIO' : campos.get('tipo'),
      imagenUrl: String(campos.get('imagenUrl') ?? '').trim() || null,
      servicios: String(campos.get('servicios') ?? '').split(',').map((servicio) => servicio.trim()).filter(Boolean),
    };
    cancelarBusqueda();
    setGuardando(true);
    setMensaje('');
    setErrorGuardado('');
    try {
      const direccion = String(contenido.direccion ?? '').trim();
      const punto = puntoElegido ?? (direccion === sede?.direccion ? puntoGuardado : undefined)
        ?? await buscarEnMapa(direccion, AbortSignal.timeout(8000))
          .then((coincidencias) => coincidencias.length === 1 && coincidencias[0].numeroRegistrado ? coincidencias[0] : undefined)
          .catch(() => undefined);
      const datosSede = punto ? { ...contenido, latitud: punto.lat, longitud: punto.lng } : contenido;
      const { data } = sede
        ? await apiClient.patch<Aliado>(`/sedes/${sede.id}`, datosSede)
        : await apiClient.post<Aliado>('/sedes', datosSede);
      setResultado((actual) => actual?.usuarioId === user.id ? {
        ...actual,
        datos: sede ? actual.datos.map((item) => item.id === sede.id ? data : item) : [...actual.datos, data],
      } : actual);
      form.reset();
      limpiarUbicacion();
      setEditando(undefined);
      setMensaje(sede ? 'Sede actualizada.' : 'Sede publicada en el directorio.');
    } catch (err) {
      const detalle = isAxiosError(err) ? err.response?.data?.message : null;
      setErrorGuardado(Array.isArray(detalle) ? detalle.join(' ') :
        typeof detalle === 'string' ? detalle : 'No se pudo guardar la sede.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <AccountLayout title="Mis sedes" description="Publica y actualiza la información de atención de tu organización.">
      <div className="flex flex-wrap gap-3">
        <Link href="/perfil" className={accountSecondary}>Volver a mi perfil</Link>
        <Link href="/clinicas" className={accountSecondary}>Ver directorio</Link>
      </div>
      {loading ? <p role="status">Cargando tu cuenta…</p> : !puedeGestionar ? (
        <p className={accountCard}>La gestión de sedes está disponible para veterinarias y refugios aprobados.</p>
      ) : error ? <p role="alert">No se pudieron cargar tus sedes.</p> :
        !datos ? <p role="status">Cargando tus sedes…</p> : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6">
            <form key={sede?.id ?? 'nueva'} onSubmit={guardar} className="min-w-0 space-y-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:space-y-6 sm:p-6">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
                  {sede ? <Pencil className="h-5 w-5" aria-hidden="true" /> : <Building2 className="h-5 w-5" aria-hidden="true" />}
                </span>
                <h2 className="text-xl font-black tracking-tight text-slate-900">{sede ? 'Editar sede' : 'Nueva sede'}</h2>
              </div>
              <fieldset disabled={guardando} className="grid min-w-0 gap-x-4 gap-y-4 sm:grid-cols-2">
                {campos.map(({ name, label, ...props }) => (
                  <label key={name} className={etiquetaCampo}>{label}
                    <input {...props} required name={name} className={input} defaultValue={sede?.[name as 'nombre' | 'horario' | 'telefono']} />
                  </label>
                ))}
                {user.rol === 'VETERINARIA' && (
                  <label className={etiquetaCampo}>Tipo de sede
                    <select name="tipo" defaultValue={sede?.tipo ?? 'VETERINARIA'} className={input}>
                      <option value="VETERINARIA">Veterinaria</option>
                      <option value="CLINICA">Clínica</option>
                    </select>
                  </label>
                )}
                <label className={etiquetaCampo}>Servicios separados por comas
                  <input required name="servicios" maxLength={730} className={input} defaultValue={sede?.servicios.join(', ')} />
                </label>
                <label className={`${etiquetaCampo} ${user.rol === 'REFUGIO' ? 'sm:col-span-2' : ''}`}>Enlace HTTPS de la foto (opcional)
                  <input type="url" name="imagenUrl" maxLength={1000} className={input} defaultValue={sede?.imagenUrl ?? ''} />
                </label>
                <div className="min-w-0 space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 sm:col-span-2 sm:p-4">
                  <label className={etiquetaCampo}>
                    <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />Dirección y ciudad</span>
                    <input required name="direccion" minLength={5} maxLength={180} className={input} defaultValue={sede?.direccion}
                      ref={campoDireccion}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          buscarUbicacionEnMapa();
                        }
                      }}
                      onChange={(event) => {
                        cancelarBusqueda();
                        setSeleccion(undefined);
                        setDireccionModificada(event.currentTarget.value.trim() !== sede?.direccion);
                      }}
                    />
                  </label>
                  <div className="space-y-3" role="group" aria-label="Ubicación de la sede">
                    <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap">
                      <button type="button" onClick={buscarUbicacionEnMapa} disabled={buscando}
                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-bold text-white shadow-sm transition-colors enabled:hover:bg-indigo-700 ${focoBoton}`}>
                        {buscando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
                        {buscando ? 'Comprobando ubicación…' : 'Buscar en mapa'}
                      </button>
                      <button type="button" disabled={buscando}
                        onClick={() => void consultarUbicacion(async (signal) => {
                          const punto = await locate();
                          signal.throwIfAborted();
                          await verificarPunto(punto, signal);
                        })}
                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2.5 text-sm font-bold text-indigo-700 transition-colors enabled:hover:bg-indigo-50 ${focoBoton}`}>
                        <Crosshair className="w-4 h-4" aria-hidden="true" />
                        Mi ubicación
                      </button>
                    </div>
                    {mensajeUbicacion && <p role="status" className="rounded-xl border border-indigo-100 bg-white px-3 py-2 text-sm leading-5 text-indigo-900">{mensajeUbicacion}</p>}
                    {puntoMapa && !buscando && (
                      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Ubicación confirmada correctamente.
                      </div>
                    )}
                    {resultados.length > 0 && (
                      <ul className="space-y-2" aria-label="Coincidencias de dirección">
                        {resultados.map((resultado) => (
                          <li key={`${resultado.lat},${resultado.lng},${resultado.etiqueta}`}>
                            <button type="button" disabled={buscando}
                              onClick={() => seleccionarPunto(resultado, resultado.municipio)}
                              className={`w-full rounded-xl border border-indigo-100 bg-white px-3 py-2.5 text-left text-sm text-indigo-950 transition-colors enabled:hover:border-indigo-300 enabled:hover:bg-indigo-50 ${focoBoton}`}>
                              <span className="block font-semibold">{resultado.etiqueta}</span>
                              {!resultado.numeroRegistrado && (
                                <span className="block text-xs text-indigo-700">Ubicación aproximada. Ajusta el punto si hace falta.</span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="flex items-start gap-1.5 text-xs leading-5 text-slate-600">
                      <Crosshair className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>Haz clic en el mapa para ajustar las coordenadas exactas.</span>
                    </p>
                    <div className="relative isolate h-52 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm sm:h-64">
                      <MapaInteractivo
                        lat={puntoMapa?.lat}
                        lng={puntoMapa?.lng}
                        mostrarMarcador={!!puntoMapa}
                        etiqueta={sede?.nombre ?? 'Ubicación registrada'}
                        onSeleccionarUbicacion={guardando ? undefined : (punto) => {
                          void consultarUbicacion((signal) => verificarPunto(punto, signal));
                        }}
                      />
                    </div>
                  </div>
                </div>
              </fieldset>
              {mensaje && (
                <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{mensaje}
                </p>
              )}
              {errorGuardado && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{errorGuardado}
                </p>
              )}
              <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row">
                <button disabled={guardando || buscando} className={`${accountPrimary} min-h-11 disabled:cursor-not-allowed`}>
                  {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : sede ? <Save className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                  {guardando ? 'Guardando…' : sede ? 'Guardar cambios' : 'Publicar sede'}
                </button>
                {sede && <button type="button" disabled={guardando} className={`${accountSecondary} min-h-11 disabled:cursor-not-allowed disabled:opacity-50`} onClick={() => { limpiarUbicacion(); setEditando(undefined); }}>Cancelar edición</button>}
              </div>
            </form>
            <section className={`${accountCard} min-w-0`} aria-label="Sedes publicadas">
              <h2 className="text-xl font-black">Sedes publicadas</h2>
              {datos.length === 0 ? <p className="mt-3 text-sm text-slate-600">Aún no has publicado sedes.</p> : (
                <ul className="mt-2 divide-y divide-slate-200">
                  {datos.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div><p className="font-bold">{item.nombre}</p><p className="text-sm text-slate-600">{item.direccion}</p></div>
                      <button type="button" disabled={guardando} className={accountSecondary} onClick={() => {
                        setMensaje('');
                        setErrorGuardado('');
                        limpiarUbicacion();
                        setEditando({ usuarioId: user.id, sede: item });
                      }}>Editar</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
    </AccountLayout>
  );
}
