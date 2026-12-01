const proveedor = (process.env.NEXT_PUBLIC_GEOCODER_URL?.trim() || 'https://nominatim.openstreetmap.org').replace(/\/+$/, '');

const nominatimCache = new Map<string, unknown>();
let nextNominatimRequest = 0;

export async function consultarGeocodificador<T>(path: 'search' | 'reverse', params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const url = new URL(proveedor + '/' + path);
  url.search = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', 'accept-language': 'es', ...params }).toString();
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
