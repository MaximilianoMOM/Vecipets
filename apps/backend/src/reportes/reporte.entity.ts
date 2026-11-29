
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Usuario } from '../usuarios/usuario.entity';

export enum TipoReporte {
  PERDIDA = 'PERDIDA',
  HALLAZGO = 'HALLAZGO',
}

export enum EstadoAprobacionReporte {
  PENDIENTE = 'PENDIENTE',
  APROBADO = 'APROBADO',
  RECHAZADO = 'RECHAZADO',
}

export enum EstadoReporte {
  PENDIENTE = 'PENDIENTE',
  PUBLICO = 'PUBLICO',
  RECHAZADO = 'RECHAZADO',
  RESUELTO = 'RESUELTO',
  CERRADO = 'CERRADO',
}

@Entity('reportes')
export class Reporte {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'enviado_revision', type: 'boolean', default: true })
  enviadoRevision: boolean;

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'usuario_id' })
  usuario: Usuario;

  @Column({ type: 'varchar', length: 20 })
  tipo: TipoReporte;

  @Column({ type: 'varchar', length: 100 })
  nombre: string;

  @Column({ type: 'varchar', length: 30 })
  especie: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  raza: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  color: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  tamano: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  sexo: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  edad: string | null;

  @Column({ type: 'text' })
  descripcion: string;

  @Column({ type: 'date', name: 'fecha_evento' })
  fechaEvento: string;

  @Column({
    type: 'varchar',
    length: 150,
    name: 'barrio_sector',
  })
  barrioSector: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  departamento: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  ciudad: string | null;

  @Column({ type: 'text', name: 'imagen_url' })
  imagenUrl: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: EstadoAprobacionReporte.PENDIENTE,
    name: 'estado_aprobacion',
  })
  estadoAprobacion: EstadoAprobacionReporte;

  @Column({
    type: 'varchar',
    length: 20,
    default: EstadoReporte.PENDIENTE,
  })
  estado: EstadoReporte;

  @Column({
    type: 'boolean',
    default: false,
    name: 'es_turbo',
  })
  esTurbo: boolean;

  @Column({
    type: 'timestamptz',
    nullable: true,
    name: 'turbo_activada_en',
  })
  turboActivadaEn: Date | null;

  @Column({
    type: 'timestamptz',
    nullable: true,
    name: 'turbo_vence_en',
  })
  turboVenceEn: Date | null;

  // Ubicación geográfica del reporte
  @Column({
    type: 'numeric',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  latitud: string | null;

  @Column({
    type: 'numeric',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  longitud: string | null;

  @Column({
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  direccion: string | null;

  @Column({
    type: 'varchar',
    length: 250,
    nullable: true,
  })
  referencia: string | null;

  @Column({
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
    name: 'recompensa',
  })
  recompensa: number | null;

  @Column({ name: 'publicado_en', type: 'timestamptz', nullable: true })
  publicadoEn: Date | null;

  @CreateDateColumn({
    name: 'creado_en',
    type: 'timestamptz',
  })
  creadoEn: Date;

  @UpdateDateColumn({
    name: 'actualizado_en',
    type: 'timestamptz',
  })
  actualizadoEn: Date;
}
