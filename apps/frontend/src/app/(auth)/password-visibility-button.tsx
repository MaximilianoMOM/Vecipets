import { Eye } from 'lucide-react';

export function PasswordVisibilityButton({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      onClick={onToggle}
      className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-gray-600 hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      {visible ? <Eye aria-hidden="true" className="h-5 w-5" /> : <span aria-hidden="true">🙈</span>}
    </button>
  );
}
