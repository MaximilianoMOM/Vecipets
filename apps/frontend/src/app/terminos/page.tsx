import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Términos y Condiciones | VeciPets' };

export default function TerminosPage() {
    return (
        <article className="mx-auto max-w-3xl space-y-6 px-4 py-12 leading-relaxed text-slate-700 sm:px-6">
            <h1 className="text-3xl font-extrabold text-slate-900">Términos y Condiciones</h1>
            <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">Borrador para revisión. Pendiente de confirmar la dirección de contacto, la identidad del titular que recibe los pagos y la fecha de vigencia.</p>
            <p>VeciPets ayuda a difundir reportes de mascotas perdidas y encontradas, comunicar avistamientos y consultar servicios para mascotas.</p>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Responsables de VeciPets</h2>
                <p>Maximiliano Osorio Moreno, Jennedyth Katerine Perez Barrios y Michell Lorena Roldan Moncada son responsables de la operación de VeciPets en Medellín, Colombia.</p>
                <p>Teléfono de contacto <a className="font-semibold text-blue-700 underline" href="tel:+573236874610">+57 323 687 4610</a>. Para escribir por correo, visita <Link className="font-semibold text-blue-700 underline" href="/contacto">Contacto y Ayuda</Link>.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Cuenta y seguridad</h2>
                <p>Usa un correo al que tengas acceso y mantén actualizados tus datos. La verificación del correo permite confirmar que puedes recibir comunicaciones de la cuenta. Mantén tu contraseña y los códigos de verificación o recuperación en privado. Si pierdes el acceso, utiliza la opción de recuperación de contraseña.</p>
                <p>Las cuentas de veterinarias y refugios se revisan antes de aprobarse. Proporciona información verificable sobre el establecimiento y usa este tipo de cuenta solo si tienes autorización para representarlo.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Reportes y avistamientos</h2>
                <p>Publica información veraz y usa fotos que tengas permiso de compartir. Evita publicar datos personales de otras personas sin autorización. Si recuperas a tu mascota, marca el reporte como resuelto.</p>
                <p>VeciPets usa Roboflow para analizar las fotografías. Los reportes estándar pueden publicarse automáticamente si la foto supera la validación. Los casos dudosos y las Alertas Turbo requieren revisión administrativa. VeciPets puede rechazar o retirar publicaciones que incumplan estas reglas.</p>
                <p>Al comunicar un avistamiento, distingue lo que viste de lo que supones. Usa los datos de contacto del tutor para ayudar con ese reporte y evita compartirlos fuera de la plataforma sin su permiso. Está prohibido hacerse pasar por otra persona, publicar reportes falsos, acosar a otros usuarios o usar sus datos para enviar publicidad o pedir pagos fraudulentos.</p>
                <p>VeciPets no requiere que publiques datos sensibles. Evita subir contraseñas, códigos de acceso, datos de tarjetas, datos biométricos, información de salud de personas o información que permita identificar a menores. Si necesitas corregir o retirar contenido que exponga estos datos, escribe a <Link className="font-semibold text-blue-700 underline" href="/contacto">Contacto y Ayuda</Link> e indica el reporte o avistamiento.</p>
                <p>Al enviar contenido, autorizas su uso para revisar, mostrar y difundir el reporte dentro de las funciones de VeciPets. Si la foto o el texto pertenece a otra persona, consigue su permiso antes de publicarlo.</p>
            </section>
            <section className="space-y-2">
                <h2 id="alerta-turbo" className="text-xl font-bold text-slate-900">Alerta Turbo</h2>
                <p>Por $15.000 COP, Alerta Turbo destaca un reporte de mascota perdida, incluso en la portada mientras esté activo. El pago se procesa mediante Wompi. La activación requiere pago confirmado y aprobación administrativa.</p>
                <p>La vigencia es de siete días desde la activación. La alerta deja de mostrarse como activa si vence o si el reporte deja de estar publicado. El servicio amplía la visibilidad del reporte durante ese periodo.</p>
                <p>Antes de pagar, comprueba el precio, el reporte asociado y los datos de la transacción. Si recibes un comprobante, guarda la referencia para poder identificar el pago en caso de consulta. El estado del pago y el de la activación se consultan por separado.</p>
                <p>Si el pago se confirma y la alerta se rechaza o no se activa, comparte el número del reporte y la referencia del pago por <Link className="font-semibold text-blue-700 underline" href="/contacto">Contacto y Ayuda</Link> para solicitar una revisión. Se respetan los derechos del consumidor aplicables.</p>
                <p>Puedes usar el mismo canal para solicitar una devolución o ejercer el retracto o la reversión del pago cuando correspondan. Indica qué ocurrió y conserva el comprobante. Comparte la referencia de pago y evita enviar números completos de tarjeta o claves bancarias.</p>
                <p>Si VeciPets confirma un cobro aprobado y que la alerta nunca se activó, corresponde devolver el total del importe cobrado. El equipo de soporte verifica la referencia con Wompi, comunica el resultado y coordina la devolución al medio original cuando esté disponible o mediante un medio acordado con el titular del pago.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Veterinarias, refugios y jornadas</h2>
                <p>Consulta en la ficha correspondiente qué establecimiento organiza la jornada o presta el servicio. Antes de reservar, revisa el lugar, la fecha, los requisitos y los costos informados para esa actividad. Si cambian tus planes o tienes un problema con el cupo, usa el canal de ayuda con la referencia de tu reserva.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Ayuda y reclamos</h2>
                <p>Escribe a <a className="break-all font-semibold text-blue-700 underline" href="mailto:comunidadvecipets@gmail.com">comunidadvecipets@gmail.com</a> para pedir ayuda, informar de un abuso o presentar un reclamo. También puedes consultar la <Link className="font-semibold text-blue-700 underline" href="/privacidad">Política de Privacidad</Link> y acudir a la <a className="font-semibold text-blue-700 underline" href="https://www.sic.gov.co/">Superintendencia de Industria y Comercio</a>.</p>
            </section>
        </article>
    );
}
