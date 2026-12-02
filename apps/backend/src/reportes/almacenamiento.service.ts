
import {
  Injectable,
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { randomUUID } from 'crypto';

const CARPETA_REPORTES = 'vecipets/reportes';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const EXTENSIONES_PERMITIDAS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class AlmacenamientoService {
  private readonly logger = new Logger(AlmacenamientoService.name);

  private configurarCloudinary() {
    const cloud_name = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const api_key = process.env.CLOUDINARY_API_KEY?.trim();
    const api_secret = process.env.CLOUDINARY_API_SECRET?.trim();
    if (!cloud_name || !api_key || !api_secret) {
      throw new ServiceUnavailableException('El almacenamiento de fotografías no está disponible.');
    }
    cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
  }

  validarBuffer(buffer: Buffer, mimetype: string): string {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('El archivo de imagen está vacío.');
    }

    if (buffer.length > MAX_BYTES) {
      throw new BadRequestException(
        'La fotografía excede el tamaño máximo permitido de 5 MB.',
      );
    }

    const extension = EXTENSIONES_PERMITIDAS[mimetype.toLowerCase()];
    if (!extension) {
      throw new BadRequestException(
        'Formato no permitido. Solo se aceptan imágenes JPG, PNG o WEBP.',
      );
    }

    // Validación de números mágicos (firmas de archivo reales en binario)
    const esJpeg =
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const esPng =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const esWebp =
      buffer.length > 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';

    if (!(extension === 'jpg' ? esJpeg : extension === 'png' ? esPng : esWebp)) {
      throw new BadRequestException(
        'El archivo no corresponde a una imagen válida o está dañado.',
      );
    }

    return extension;
  }

  async guardarImagen(buffer: Buffer, mimetype: string) {
    this.validarBuffer(buffer, mimetype);
    this.configurarCloudinary();
    const publicId = CARPETA_REPORTES + '/reporte-' + randomUUID();

    try {
      const resultado = await new Promise<UploadApiResponse>((resolve, reject) => {
        cloudinary.uploader.upload_stream({
          public_id: publicId,
          asset_folder: CARPETA_REPORTES,
          resource_type: 'image',
          overwrite: false,
          timeout: 20000,
        }, (error, imagen) => {
          if (error || !imagen) reject(error ?? new Error('Respuesta vacía de Cloudinary'));
          else resolve(imagen);
        }).on('error', reject).end(buffer);
      });

      if (!resultado.secure_url?.startsWith('https://') || resultado.public_id !== publicId) {
        throw new Error('Cloudinary devolvió una referencia inesperada');
      }
      return { url: resultado.secure_url, publicId };
    } catch {
      await this.eliminarNuevaImagen(publicId);
      throw new ServiceUnavailableException('No se pudo guardar la fotografía. Intenta nuevamente.');
    }
  }

  async eliminarNuevaImagen(publicId: string): Promise<void> {
    try {
      this.configurarCloudinary();
      const resultado = await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
      if (resultado.result !== 'ok' && resultado.result !== 'not found') {
        this.logger.error('Cloudinary no confirmó la eliminación de ' + publicId);
      }
    } catch {
      this.logger.error('No se pudo limpiar la imagen nueva ' + publicId);
    }
  }
}
