export type Coordinates = { lat: number; lng: number };
type Address = { lat: string; lon: string; display_name: string; address?: Record<string, string> };

export function validCoordinates({ lat, lng }: Coordinates) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

const nominatimCache = new Map<string, unknown>();
let nextNominatimRequest = 0;

async function request<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const base = process.env.NEXT_PUBLIC_GEOCODER_URL;
  if (!base?.trim()) throw new Error('La búsqueda por dirección no está habilitada. Selecciona un punto en el mapa o usa Mi ubicación.');
  const url = new URL(base.trim().replace(/\/+$/, '') + '/' + path);
  url.search = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', ...params }).toString();
  const isPublicNominatim = url.hostname === 'nominatim.openstreetmap.org';
  if (isPublicNominatim) {
    const cached = nominatimCache.get(url.href);
    if (cached !== undefined) return cached as T;
    const start = Math.max(Date.now(), nextNominatimRequest);
    nextNominatimRequest = start + 1100;
    if (start > Date.now()) await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
    signal.throwIfAborted();
  }
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  if (!response.ok) throw new Error('El servicio de direcciones no respondió. Intenta más tarde.');
  const data = await response.json() as T;
  if (isPublicNominatim) {
    if (nominatimCache.size >= 64) {
      const oldest = nominatimCache.keys().next().value;
      if (oldest !== undefined) nominatimCache.delete(oldest);
    }
    nominatimCache.set(url.href, data);
  }
  return data;
}

function formatSector(address: Address['address'] = {}) {
  return [
    address.neighbourhood || address.suburb || address.quarter || address.city_district,
    address.city || address.town || address.village || address.municipality,
  ].filter(Boolean).join(', ').slice(0, 150);
}

export async function searchAddress(address: string, signal: AbortSignal) {
  const results = await request<Address[]>('search', {
    q: address.replace(/\s*#\s*/g, ' '),
    countrycodes: 'co',
    viewbox: '-75.74,6.46,-75.43,6.05',
    limit: '1',
  }, signal);
  const result = results[0];
  const point = { lat: Number(result?.lat), lng: Number(result?.lon) };
  if (!result?.display_name || !validCoordinates(point)) throw new Error('No encontramos la dirección. Incluye el municipio o selecciona el punto en el mapa.');
  return { ...point, sector: formatSector(result.address) };
}

function normalizarDireccion(direccion: string) {
  return direccion.normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export async function ubicarSede(direccion: string, signal: AbortSignal): Promise<Coordinates | undefined> {
  if (!process.env.NEXT_PUBLIC_GEOCODER_URL) return;
  const consulta = normalizarDireccion(direccion);
  const resultados = await request<Address[]>('search', {
    q: direccion,
    countrycodes: 'co',
    limit: '5',
  }, signal);
  const puntos = new Map<string, Coordinates>();
  for (const resultado of resultados) {
    const { road, house_number, city, town, municipality, village } = resultado.address ?? {};
    if (!road || !house_number) continue;
    const municipio = city || town || municipality || village;
    if (!municipio) continue;
    const calle = normalizarDireccion(road);
    const numero = normalizarDireccion(house_number);
    const prefijos = [`${calle} ${numero} `, `${numero} ${calle} `];
    const prefijo = prefijos.find((valor) => consulta.startsWith(valor));
    if (!prefijo || !` ${consulta.slice(prefijo.length)} `.includes(` ${normalizarDireccion(municipio)} `)) continue;
    if (!resultado.lat?.trim() || !resultado.lon?.trim()) continue;
    const punto = { lat: Number(resultado.lat), lng: Number(resultado.lon) };
    if (validCoordinates(punto)) puntos.set(`${punto.lat},${punto.lng}`, punto);
  }
  if (puntos.size === 1) return puntos.values().next().value;
}

export async function reverseAddress(point: Coordinates, signal: AbortSignal) {
  if (!validCoordinates(point)) throw new Error('Las coordenadas no son válidas.');
  const result = await request<Address>('reverse', { lat: String(point.lat), lon: String(point.lng) }, signal);
  if (!result.display_name) throw new Error('No encontramos una dirección para ese punto.');
  return {
    address: result.display_name.slice(0, 200),
    sector: formatSector(result.address),
  };
}

export function locate(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) {
      return reject(new Error('Mi ubicación requiere una página segura (HTTPS). Selecciona un punto en el mapa.'));
    }
    if (!navigator.geolocation) {
      return reject(new Error('Este navegador no ofrece geolocalización. Selecciona un punto en el mapa.'));
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      ({ code }) => {
        if (code === 1) {
          reject(new Error('El navegador bloqueó el acceso a tu ubicación. Permítelo para Vecipets y vuelve a intentar, o selecciona un punto en el mapa.'));
        } else if (code === 3) {
          reject(new Error('Tu dispositivo tardó demasiado en ubicarte. Intenta de nuevo o selecciona un punto en el mapa.'));
        } else {
          reject(new Error('Tu dispositivo no pudo determinar tu ubicación. Activa la ubicación del dispositivo e intenta de nuevo, o selecciona un punto en el mapa.'));
        }
      },
      { timeout: 15000, maximumAge: 0, enableHighAccuracy: false },
    );
  });
}
