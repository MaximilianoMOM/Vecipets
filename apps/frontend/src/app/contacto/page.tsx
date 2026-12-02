import type { Metadata } from 'next';
import { Mail } from 'lucide-react';

export const metadata: Metadata = {
    title: 'Contacto y Ayuda | VeciPets',
};

const correo = 'comunidadvecipets@gmail.com';

export default function ContactoPage() {
    return (
        <section className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                <h1 className="text-3xl font-extrabold text-slate-900">Contacto y Ayuda</h1>
                <p className="mt-3 text-slate-600">Si tienes preguntas sobre VeciPets o necesitas ayuda, escríbenos a:</p>
                <p className="mt-2 break-all font-semibold text-blue-700">{correo}</p>
                <a
                    href={`mailto:${correo}`}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 font-semibold text-white hover:bg-blue-700"
                >
                    <Mail className="h-5 w-5" aria-hidden="true" />
                    Escríbenos
                </a>
            </div>
        </section>
    );
}
