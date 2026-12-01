import { consultarGeocodificador } from './geocodificador';

export type Coordinates = { lat: number; lng: number };
type Address = { lat: string; lon: string; display_name: string; address?: Record<string, string> };

export function validCoordinates({ lat, lng }: Coordinates) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

function formatSector(address: Address['address'] = {}) {
  return [
    address.neighbourhood || address.suburb || address.quarter || address.residential || address.city_district,
    address.city || address.town || address.village || address.municipality,
  ].filter(Boolean).join(', ').slice(0, 150);
}

export async function searchAddress(address: string, signal: AbortSignal) {
  const results = await consultarGeocodificador<Address[]>('search', {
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
  const resultados = await consultarGeocodificador<Address[]>('search', {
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
  const result = await consultarGeocodificador<Address>('reverse', { lat: String(point.lat), lon: String(point.lng) }, signal);
  if (!result.display_name) throw new Error('No encontramos una dirección para ese punto.');
  return {
    address: result.display_name.slice(0, 200),
    sector: formatSector(result.address),
  };
}

export function locate(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('El navegador no permite obtener la ubicación.'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => reject(new Error('No se pudo obtener tu ubicación. Revisa el permiso del navegador.')),
      { timeout: 10000, enableHighAccuracy: true },
    );
  });
}
