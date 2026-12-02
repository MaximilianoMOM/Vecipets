
'use client';

import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { Lock, Mail } from 'lucide-react';
import { PasswordVisibilityButton } from '../password-visibility-button';
import { authBackground, authCard, authLogo, authTitle, authSubtitle, authLabel, authInput, authInputIcon, authSubmit } from '../auth-styles';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { apiClient } from '@/lib/api-client';
import { GoogleAuthButton } from '../google-auth-button';
import { useRecaptcha } from '../use-recaptcha';
import { useState } from 'react';
import axios from 'axios';
import { enlaceSocialValido, mensajeSinRedes, redesSociales, type RedSocial } from '@/lib/solicitud-establecimiento';

const plataformas = Object.keys(redesSociales) as RedSocial[];
const fieldClassName = `mt-1.5 ${authInput} px-3`;

const schema = yup.object({
  email: yup
    .string()
    .email('Correo no válido')
    .required('El correo es obligatorio'),

  password: yup
    .string()
    .min(8, 'La contraseña debe tener mínimo 8 caracteres')
    .max(72, 'La contraseña es demasiado larga')
    .required('La contraseña es obligatoria'),

  name: yup.string().required('El nombre es obligatorio'),
  lastname: yup.string().required('El apellido es obligatorio'),
  autorizaDatos: yup.boolean().oneOf([true], 'Autoriza el tratamiento de datos para crear tu cuenta.').required(),

  rol: yup
    .mixed<'CIUDADANO' | 'REFUGIO' | 'VETERINARIA'>()
    .oneOf(['CIUDADANO', 'REFUGIO', 'VETERINARIA'])
    .required('Selecciona un tipo de cuenta'),

  establecimiento: yup.object({
    nombre: yup.string().trim().required('El nombre del establecimiento es obligatorio').max(100, 'El nombre no puede superar 100 caracteres'),
    direccion: yup.string().trim().required('La dirección del establecimiento es obligatoria').max(180, 'La dirección no puede superar 180 caracteres'),
    instagram: campoRed('instagram'),
    facebook: campoRed('facebook'),
    tiktok: campoRed('tiktok'),
  }).default(undefined).when('rol', {
    is: (rol: string) => rol === 'REFUGIO' || rol === 'VETERINARIA',
    then: (establecimiento) => establecimiento.required().test('al-menos-una-red', mensajeSinRedes, campos =>
      plataformas.some(red => Boolean(campos?.[red])),
    ),
    otherwise: (establecimiento) => establecimiento.strip(),
  }),
});

function campoRed(red: RedSocial) {
  return yup.string().trim().test('enlace-social', 'Ingresa un enlace válido de ' + redesSociales[red] + '.', valor =>
    !valor || enlaceSocialValido(valor, red),
  );
}

type RegisterData = yup.InferType<typeof schema>;

export default function RegistroPage() {
  const router = useRouter();
  const [apiError, setApiError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const recaptcha = useRecaptcha('register');

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterData>({
    resolver: yupResolver(schema),
    shouldUnregister: true,
    defaultValues: {
      rol: 'CIUDADANO',
      autorizaDatos: false,
    },
  });
  const rol = watch('rol');

  const onSubmit = async (data: RegisterData) => {
    setApiError(null);

    let recaptchaToken: string;
    try {
      recaptchaToken = await recaptcha.getToken();
    } catch {
      setApiError('No se pudo completar reCAPTCHA. Intenta nuevamente.');
      return;
    }

    try {
      const nombreCompleto =
        `${data.name.trim()} ${data.lastname.trim()}`.trim();

      await apiClient.post('/usuarios', {
        nombre: nombreCompleto,
        correo: data.email.trim().toLowerCase(),
        password: data.password,
        rol: data.rol,
        ...(data.rol !== 'CIUDADANO' ? { establecimiento: data.establecimiento } : {}),
        recaptchaToken,
      });

      router.push(
        `/verificar-correo?correo=${encodeURIComponent(
          data.email.trim().toLowerCase(),
        )}`,
      );
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (status === 400) {
          setApiError(
            typeof error.response?.data?.message === 'string' && data.rol !== 'CIUDADANO'
              ? error.response.data.message
              : 'Revisa los datos. Verifica que la contraseña tenga mínimo 8 caracteres.',
          );
        } else {
          const message = error.response?.data?.message;
          setApiError(
            typeof message === 'string'
              ? message
              : 'No se pudo completar el registro. Intenta nuevamente.',
          );
        }
      } else {
        setApiError('Ocurrió un error inesperado.');
      }
    }
  };

  return (
    <section className={authBackground}>
      {recaptcha.script}
      <div className={authCard}>
        <header className="mb-6 text-center">
          <Image
            src="/logo-vecipets.png"
            alt="VeciPets"
            width={120}
            height={80}
            className={authLogo}
          />
          <h1 className={authTitle}>Crear cuenta</h1>
          <p className={authSubtitle}>Regístrate en VeciPets</p>
        </header>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="register-name" className={authLabel}>
              Nombre
            </label>
            <input
              id="register-name"
              type="text"
              {...register('name')}
              className={fieldClassName}
            />
            {errors.name && (
              <p className="mt-1 text-sm text-red-600">
                {errors.name.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-lastname" className={authLabel}>
              Apellido
            </label>
            <input
              id="register-lastname"
              type="text"
              {...register('lastname')}
              className={fieldClassName}
            />
            {errors.lastname && (
              <p className="mt-1 text-sm text-red-600">
                {errors.lastname.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-email" className={authLabel}>
              Correo electrónico
            </label>
            <div className="relative mt-1.5">
              <Mail aria-hidden="true" className={authInputIcon} />
              <input
                id="register-email"
                type="email"
                {...register('email')}
                className={`${authInput} pl-10 pr-3`}
              />
            </div>
            {errors.email && (
              <p className="mt-1 text-sm text-red-600">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-password" className={authLabel}>
              Contraseña
            </label>
            <div className="relative mt-1.5">
              <Lock aria-hidden="true" className={authInputIcon} />
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                {...register('password')}
                className={`${authInput} pl-10 pr-12 [&::-ms-reveal]:hidden`}
              />
              <PasswordVisibilityButton
                visible={showPassword}
                onToggle={() => setShowPassword((visible) => !visible)}
              />
            </div>
            {errors.password && (
              <p className="mt-1 text-sm text-red-600">
                {errors.password.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-role" className={authLabel}>
              Tipo de cuenta
            </label>
            <select
              id="register-role"
              {...register('rol')}
              className={fieldClassName}
            >
              <option value="CIUDADANO">Ciudadano</option>
              <option value="REFUGIO">Refugio</option>
              <option value="VETERINARIA">Veterinaria o clínica</option>
            </select>
            {errors.rol && (
              <p className="mt-1 text-sm text-red-600">
                {errors.rol.message}
              </p>
            )}
          </div>

          {(rol === 'REFUGIO' || rol === 'VETERINARIA') && (
            <>
              {([
                ['nombre', rol === 'REFUGIO' ? 'Nombre del refugio' : 'Nombre de la veterinaria o clínica', 'text'],
                ['direccion', 'Dirección física (calle o carrera)', 'text'],
                ...plataformas.map(red => [red, redesSociales[red], 'url'] as const),
              ] as const).map(([campo, etiqueta, tipo]) => {
                const errorCampo = errors.establecimiento?.[campo]?.message;
                const id = 'establecimiento-' + campo;
                return (
                  <div key={campo}>
                    <label htmlFor={id} className={authLabel}>{etiqueta}</label>
                    <input
                      id={id}
                      type="text"
                      inputMode={tipo === 'url' ? 'url' : undefined}
                      aria-invalid={Boolean(errorCampo)}
                      aria-describedby={errorCampo ? id + '-error' : undefined}
                      {...register(`establecimiento.${campo}`)}
                      className={fieldClassName}
                    />
                    {errorCampo && <p id={id + '-error'} className="mt-1 text-sm text-red-600">{errorCampo}</p>}
                  </div>
                );
              })}
              {errors.establecimiento?.message && (
                <p role="alert" className="mt-1 text-sm text-red-600">{errors.establecimiento.message}</p>
              )}
            </>
          )}

          {(rol === 'REFUGIO' || rol === 'VETERINARIA') && (
            <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
              Verifica tu correo y espera a que VeciPets apruebe tu solicitud. Una vez aprobada, podrás iniciar sesión y publicar.
            </p>
          )}

          {apiError && (
            <p className="text-center text-sm text-red-600">
              {apiError}
            </p>
          )}

          <div className="rounded-xl bg-blue-50 p-3 text-sm text-slate-700">
            <label className="flex items-start gap-2">
              <input type="checkbox" {...register('autorizaDatos')} className="mt-1 accent-blue-600" required />
              <span>Autorizo a VeciPets a usar los datos de este formulario para crear, verificar y administrar mi cuenta.</span>
            </label>
            <p className="mt-2">Consulta tus derechos en la <Link href="/privacidad" target="_blank" className="font-semibold text-blue-700 underline">Política de Privacidad</Link> y revisa los <Link href="/terminos" target="_blank" className="font-semibold text-blue-700 underline">Términos y Condiciones</Link>.</p>
            {errors.autorizaDatos && <p role="alert" className="mt-2 text-red-700">{errors.autorizaDatos.message}</p>}
          </div>
          <button
            type="submit"
            disabled={isSubmitting || !recaptcha.ready}
            className={authSubmit}
          >
            {isSubmitting ? 'Registrando...' : 'Crear cuenta'}
          </button>
          {recaptcha.error}
        </form>
        <div className="mt-5 border-t border-gray-200 pt-4">
          <GoogleAuthButton />
          <p className="mt-2 text-center text-sm text-gray-600">
            Disponible para cuentas de ciudadano.
          </p>
        </div>
      </div>
    </section>
  );
}
