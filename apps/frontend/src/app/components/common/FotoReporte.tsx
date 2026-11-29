'use client';

import { useState } from 'react';

export default function FotoReporte({ src, alt, className }: {
  src?: string;
  alt: string;
  className: string;
}) {
  const [imagenFallida, setImagenFallida] = useState<string>();
  if (!src || imagenFallida === src) {
    return (
      <span className={`${className} flex min-h-12 items-center justify-center bg-slate-100 px-2 text-center text-xs text-slate-500`}>
        Imagen no disponible
      </span>
    );
  }
  return <img src={src} alt={alt} className={className} onError={() => setImagenFallida(src)} />;
}
