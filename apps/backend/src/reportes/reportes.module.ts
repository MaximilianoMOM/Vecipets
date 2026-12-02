
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AliadoMapa } from './aliado-mapa.entity';
import { AliadosMapaController } from './aliados-mapa.controller';
import { Avistamiento } from './avistamiento.entity';
import { CorreoAvistamientosService } from './correo-avistamientos.service';
import { AvistamientosController } from './avistamientos.controller';
import { Reporte } from './reporte.entity';
import { Usuario } from '../usuarios/usuario.entity';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { ValidacionImagenesModule } from '../validacion-imagenes/validacion-imagenes.module';
import { PagosModule } from '../pagos/pagos.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';

import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';

import { ReportesController } from './reportes.controller';
import { VencimientoReportesService } from './vencimiento-reportes.service';
import { ReportesService } from './reportes.service';
import { AlmacenamientoService } from './almacenamiento.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Reporte, Usuario, Avistamiento, AliadoMapa]),
    UsuariosModule,
    ValidacionImagenesModule,
    PagosModule,
    NotificacionesModule,
  ],
  controllers: [ReportesController, AvistamientosController, AliadosMapaController],
  providers: [
    ReportesService,
    VencimientoReportesService,
    CorreoAvistamientosService,
    AlmacenamientoService,
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [ReportesService],
})
export class ReportesModule {}
