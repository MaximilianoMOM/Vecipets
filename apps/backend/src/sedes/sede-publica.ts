import type { FindOptionsWhere } from 'typeorm';
import type { Sede } from './sede.entity';

export const sedePublica: FindOptionsWhere<Sede> = {
  organizador: { estadoAprobacion: 'APROBADO', correoVerificado: true },
};
