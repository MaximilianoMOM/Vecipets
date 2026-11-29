import { backendApiUrl } from './api-url';

const hostsLocales = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'];

export function obtenerUrlImagen(valor?: string | null): string | undefined {
  const referencia = valor?.trim();
  if (!referencia) return undefined;

  try {
    const backend = new URL(backendApiUrl(process.env.NEXT_PUBLIC_API_URL));
    const imagen = new URL(referencia, backend.origin);

    if (!['http:', 'https:'].includes(imagen.protocol)) return undefined;

    const rutaLegada = imagen.pathname.match(/^\/(?:api\/v1\/)?(uploads\/.+)$/);
    if (rutaLegada && (imagen.origin === backend.origin || hostsLocales.includes(imagen.hostname))) {
      return new URL('/' + rutaLegada[1] + imagen.search, backend.origin).href;
    }

    if (imagen.hostname === 'res.cloudinary.com') imagen.protocol = 'https:';
    if (process.env.NODE_ENV === 'production' && imagen.protocol !== 'https:') return undefined;
    return imagen.href;
  } catch {
    return undefined;
  }
}
