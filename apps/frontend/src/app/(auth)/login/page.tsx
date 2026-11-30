
'use client';

import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Eye, Lock, Mail } from 'lucide-react';
import { useForm, SubmitHandler } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { apiClient } from '@/lib/api-client';
import { GoogleAuthButton } from '../google-auth-button';
import { useRecaptchaV2 } from '../use-recaptcha-v2';
import { useAuth } from '@/lib/auth-context';
import { useState } from 'react';

const schema = yup.object({
  correo: yup
    .string()
    .email('Correo no válido')
    .required('El correo es obligatorio'),
  password: yup
    .string()
    .required('La contraseña es obligatoria'),
}).required();

type LoginData = yup.InferType<typeof schema>;

const labelClassName = 'block text-xs font-bold uppercase tracking-wide text-gray-700';
const inputClassName = 'w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-10 text-gray-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100';
const linkClassName = 'text-sm font-semibold text-blue-700 hover:underline';

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [apiError, setApiError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const recaptcha = useRecaptchaV2();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginData>({
    resolver: yupResolver(schema),
  });

  const onSubmit: SubmitHandler<LoginData> = async (data) => {
    setApiError(null);

    const recaptchaToken = recaptcha.tomarToken();
    if (!recaptchaToken) {
      setApiError('Completa la casilla de reCAPTCHA antes de ingresar.');
      return;
    }

    try {
      await apiClient.post('/usuarios/login', { ...data, recaptchaToken });
      if (!(await refreshUser())) {
        setApiError('El navegador no pudo mantener la sesión. Intenta nuevamente.');
        return;
      }
      router.push('/');
    } catch (err: any) {
      if (err.response?.status === 401) {
        setApiError('Credenciales incorrectas.');
      } else if (err.response?.status === 403) {
        setApiError(
          err.response?.data?.message ||
          'Tu cuenta todavía no está habilitada.',
        );
      } else {
        setApiError(
          err.response?.data?.message ||
          'Error inesperado. Por favor, intenta de nuevo.',
        );
      }
    }
  };

  return (
    <section className="flex min-h-screen items-center justify-center bg-gray-50 bg-[image:radial-gradient(circle_at_top_left,rgba(251,146,60,0.23),transparent_24rem),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.22),transparent_26rem)] px-3 py-8 sm:px-4">
      <div className="w-full max-w-md rounded-[2rem] border border-gray-200 bg-white p-4 shadow-xl shadow-slate-900/10 sm:p-8">
        <header className="mb-6 text-center">
          <Image
            src="/logo-vecipets.png"
            alt="VeciPets"
            width={120}
            height={80}
            className="mx-auto mb-3 h-auto max-h-16 w-auto max-w-[120px] object-contain"
          />
          <h1 className="text-3xl font-extrabold text-gray-900">Iniciar Sesión</h1>
          <p className="mt-2 text-sm text-gray-600">Ingresa a tu cuenta para continuar.</p>
        </header>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="login-email" className={labelClassName}>
              Correo electrónico
            </label>

            <div className="relative mt-1.5">
              <Mail aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                {...register('correo')}
                className={`${inputClassName} pr-3`}
              />
            </div>

            {errors.correo && (
              <p className="mt-1 text-sm text-red-600">
                {errors.correo.message}
              </p>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <label htmlFor="login-password" className={labelClassName}>
                Contraseña
              </label>
              <a href="/recuperar-contrasena" className={linkClassName}>
                ¿Olvidaste tu contraseña?
              </a>
            </div>

            <div className="relative mt-1.5">
              <Lock aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                {...register('password')}
                className={`${inputClassName} pr-12 [&::-ms-reveal]:hidden`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-gray-600 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                {showPassword ? <Eye aria-hidden="true" className="h-5 w-5" /> : <span aria-hidden="true">🙈</span>}
              </button>
            </div>

            {errors.password && (
              <p className="mt-1 text-sm text-red-600">
                {errors.password.message}
              </p>
            )}
          </div>

          <div className="text-right">
            <a href="/verificar-correo" className={linkClassName}>
              Verificar mi correo
            </a>
          </div>

          {apiError && (
            <p className="text-center text-sm text-red-600">
              {apiError}
            </p>
          )}

          {recaptcha.casilla}

          <button
            type="submit"
            disabled={isSubmitting || !recaptcha.verificado}
            className="w-full rounded-xl bg-blue-600 py-3 font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {isSubmitting ? 'Iniciando...' : 'Ingresar a VeciPets'}
          </button>
        </form>

        <div className="relative py-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-300" />
          </div>

          <div className="relative flex justify-center">
            <span className="bg-white px-3 text-sm text-gray-500">
              O continúa con
            </span>
          </div>
        </div>

        <GoogleAuthButton />

        <p className="mt-5 border-t border-gray-200 pt-4 text-center text-sm text-gray-600">
          ¿No tienes cuenta?{' '}
          <a
            href="/registro"
            className={linkClassName}
          >
            Regístrate aquí gratis
          </a>
        </p>
      </div>
    </section>
  );
}
