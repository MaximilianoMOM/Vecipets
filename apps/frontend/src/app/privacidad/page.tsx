import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Política de Privacidad | VeciPets' };

export default function PrivacidadPage() {
    return (
        <article className="mx-auto max-w-3xl space-y-6 px-4 py-12 leading-relaxed text-slate-700 sm:px-6">
            <h1 className="text-3xl font-extrabold text-slate-900">Política de Privacidad</h1>
            <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">Borrador para revisión. Pendiente de confirmar la dirección de contacto y la fecha de vigencia.</p>
            <p>Esta política explica cómo VeciPets trata la información que compartes al usar la plataforma. VeciPets necesita algunos datos personales, como el nombre y el correo electrónico, para administrar cuentas, gestionar reportes y prestar soporte. El tratamiento se rige por la Ley 1581 de 2012 y su reglamentación aplicable en Colombia.</p>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Quién trata tus datos</h2>
                <p>Maximiliano Osorio Moreno, Jennedyth Katerine Perez Barrios y Michell Lorena Roldan Moncada son responsables del tratamiento de datos personales de VeciPets en Medellín, Colombia. El teléfono de contacto es <a className="font-semibold text-blue-700 underline" href="tel:+573236874610">+57 323 687 4610</a>.</p>
                <p>VeciPets usa los datos para operar la plataforma. Los administradores pueden consultar información necesaria para gestionar cuentas y moderar contenido, como el nombre, el correo y el estado de una cuenta. El canal para consultas de privacidad es <a className="break-all font-semibold text-blue-700 underline" href="mailto:comunidadvecipets@gmail.com">comunidadvecipets@gmail.com</a>.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Qué datos usamos y para qué</h2>
                <ul className="list-disc space-y-2 pl-5">
                    <li><strong>Cuenta.</strong> Usamos tu nombre, correo, rol y estado de verificación o aprobación para administrar tu cuenta. Si inicias sesión con Google, usamos la información de identidad que Google devuelve para autenticarte o vincular tu cuenta.</li>
                    <li><strong>Reportes y avistamientos.</strong> Usamos las fotos, descripciones, fechas y ubicaciones que compartes para revisar los reportes, ubicarlos en el mapa y facilitar la búsqueda. Si permites el acceso a la ubicación del dispositivo, la usamos para mostrarte tu posición o completar la ubicación del reporte.</li>
                    <li><strong>Pagos y reservas.</strong> Usamos el importe, la referencia y el estado de la operación para verificar pagos, gestionar el servicio solicitado y atender reclamos.</li>
                    <li><strong>Veterinarias y refugios.</strong> Usamos los datos que envías sobre el establecimiento, como nombre, dirección y enlaces de redes sociales, para evaluar su registro y gestionar su presencia en la plataforma.</li>
                    <li><strong>Soporte.</strong> Si nos escribes, recibimos tu correo y la información que incluyes para responder a tu consulta o reclamo.</li>
                </ul>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Datos sensibles y datos de menores</h2>
                <p>VeciPets no solicita ni requiere datos personales sensibles para crear una cuenta, publicar un reporte, registrar un avistamiento o comprar una Alerta Turbo. Esto incluye información sobre la salud de una persona, datos biométricos para identificarla, su origen étnico, sus creencias religiosas, sus opiniones políticas o su vida sexual. El análisis automatizado de fotografías está destinado a detectar mascotas.</p>
                <p>Evita incluir datos sensibles, documentos de identidad, rostros identificables o información de niñas, niños y adolescentes en fotografías, descripciones, avistamientos y mensajes. Si ese contenido se comparte por error, escribe al canal de privacidad con el enlace o número del reporte para solicitar su revisión o retiro.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Contraseñas, códigos y sesiones</h2>
                <p>VeciPets no almacena las contraseñas en texto legible. Al crear o restablecer una contraseña, el sistema guarda un hash de bcrypt. Ese valor permite verificar el acceso sin recuperar la contraseña original. El panel de administración no muestra tu contraseña y el proceso de recuperación te permite crear una nueva.</p>
                <p>Los códigos de verificación y recuperación tienen vigencia limitada. VeciPets usa cookies de sesión para mantener tu acceso a la plataforma. Trata tus contraseñas y códigos como información confidencial y nunca los incluyas en reportes o correos de soporte.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Qué se muestra a otras personas</h2>
                <p>Un reporte publicado puede mostrar la foto, el nombre de la mascota, la descripción, el barrio y la ubicación indicada, que puede incluir la dirección o el punto del mapa. Las vistas públicas no incluyen el nombre ni el correo del tutor en su ficha de usuario. En el detalle del reporte, las personas con cuenta aprobada y correo verificado pueden acceder a esos datos de contacto.</p>
                <p>La vista pública de avistamientos muestra una ubicación aproximada. Evita incluir documentos, datos de salud, información de menores o domicilios de terceros en fotos, descripciones o campos de ubicación sin autorización. El texto que agregues a un campo público puede quedar visible junto al reporte.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Servicios externos</h2>
                <p>Roboflow recibe la foto del reporte para evaluar si muestra una mascota. Esa evaluación puede hacer que el reporte estándar se publique automáticamente o que pase a revisión. Cloudinary permite almacenar y mostrar las fotografías.</p>
                <p>Wompi procesa los pagos. VeciPets recibe datos de la transacción, como la referencia y el resultado del pago. Introduce los datos del medio de pago solo en el formulario habilitado para el cobro y evita enviarlos por correo o incluirlos en los reportes.</p>
                <p>Google participa en la autenticación si eliges iniciar sesión con tu cuenta de Google. Los servicios externos tienen sus propias políticas para explicar cómo tratan la información que reciben.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Conservación de la información</h2>
                <ul className="list-disc space-y-2 pl-5">
                    <li><strong>Cuentas.</strong> Los datos se conservan mientras sean necesarios para administrar la cuenta y atender las solicitudes relacionadas con ella.</li>
                    <li><strong>Reportes y avistamientos.</strong> Los datos se conservan mientras sean necesarios para publicar y moderar el caso o atender una reclamación. La vigencia pública del reporte es independiente de este criterio.</li>
                    <li><strong>Pagos y reservas.</strong> Los comprobantes y referencias se conservan mientras sean necesarios para verificar operaciones, conciliar pagos, atender devoluciones y cumplir las obligaciones legales aplicables.</li>
                </ul>
                <p>Puedes solicitar la supresión de tus datos cuando ya no sean necesarios. Si existe una obligación de conservar un dato o una reclamación pendiente, se evaluará qué información debe mantenerse y por cuánto tiempo.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Autorización y cambios en la política</h2>
                <p>Cuando la ley requiera tu autorización, VeciPets debe informarte de la finalidad del tratamiento al solicitarla. Puedes pedir constancia de la autorización y solicitar su revocatoria cuando proceda. Los cambios sustanciales se deben comunicar antes de aplicar la nueva política. Si cambia la finalidad para la que se autorizó el tratamiento, se solicitará una nueva autorización cuando corresponda.</p>
            </section>
            <section className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Consultas, reclamos y derechos</h2>
                <p>Puedes consultar, actualizar o corregir tus datos, pedir prueba de tu autorización y preguntar cómo se han usado. También puedes solicitar su supresión o revocar la autorización cuando corresponda según la Ley 1581 de 2012.</p>
                <p>Escribe a <a className="break-all font-semibold text-blue-700 underline" href="mailto:comunidadvecipets@gmail.com">comunidadvecipets@gmail.com</a> con tu nombre, el correo asociado a tu cuenta y el detalle de tu solicitud. Después de agotar el trámite de consulta o reclamo, puedes acudir a la <a className="font-semibold text-blue-700 underline" href="https://www.sic.gov.co/">Superintendencia de Industria y Comercio</a>.</p>
                <p>Las consultas se atienden en un máximo de diez días hábiles desde su recibo. Si se necesita más tiempo, se debe informar el motivo y la fecha de respuesta, con una ampliación máxima de cinco días hábiles.</p>
                <p>Los reclamos completos se atienden en un máximo de quince días hábiles contados desde el día siguiente al recibo. Si se necesita una ampliación, se debe informar el motivo y la fecha de respuesta, con un máximo adicional de ocho días hábiles. Si faltan datos para tramitar el reclamo, se solicitará que se complete según el procedimiento legal.</p>
            </section>
        </article>
    );
}
