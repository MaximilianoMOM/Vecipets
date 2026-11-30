'use client';

import { API_BASE_URL } from '@/lib/api-client';
import Link from 'next/link';

export function GoogleAuthButton() {
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      window.location.assign(`${API_BASE_URL}/auth/google`);
    }}>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" required className="mt-1 accent-blue-600" />
        <span>Autorizo a VeciPets a usar mi identidad de Google para iniciar sesión o crear mi cuenta.</span>
      </label>
      <p className="text-sm text-slate-700">Consulta la <Link href="/privacidad" target="_blank" className="font-semibold text-blue-700 underline">Política de Privacidad</Link> y los <Link href="/terminos" target="_blank" className="font-semibold text-blue-700 underline">Términos y Condiciones</Link>.</p>
      <button type="submit" className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 font-medium text-gray-700 transition hover:bg-gray-50">
        Continuar con Google
      </button>
    </form>
  );
}
