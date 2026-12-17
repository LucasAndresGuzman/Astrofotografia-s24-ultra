// exportar.prueba.js — pruebas de los comandos de exportar (E12). tools/test-proyectos.mjs las
// corre en Node y en Chromium. Que los archivos se abren bien fuera de Siril lo prueba
// tools/test-exportar-web.sh con el motor real. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { comandosExportar, exportacionPorDefecto, origenReal, seEstira, tamanoSalida, nombreExportado, tamanoArchivo,
  FORMATOS, ErrorExportar } from '../app/exportar.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function falla(o, codigo) {
  try { comandosExportar({ ...exportacionPorDefecto(), ...o }, true, [1200, 800]); } catch (x) {
    if (x instanceof ErrorExportar && x.codigo === codigo) return;
    throw new Error(`esperaba ${codigo}, salió ${x.codigo ?? x.message}`);
  }
  throw new Error(`esperaba ${codigo} y no falló`);
}
const op = (o) => ({ ...exportacionPorDefecto(), ...o });
const DIM = [6000, 4000];

const casos = {
  'los cuatro formatos, de la imagen editada'() {
    igual(comandosExportar(op({}), true, DIM), ['load editado', 'savejpg exportar 95'], 'JPG por defecto');
    igual(comandosExportar(op({ formato: 'jpg', calidad: 80 }), true, DIM), ['load editado', 'savejpg exportar 80'], 'JPG calidad');
    igual(comandosExportar(op({ formato: 'png' }), true, DIM), ['load editado', 'savepng exportar'], 'PNG');
    igual(comandosExportar(op({ formato: 'tif' }), true, DIM), ['load editado', 'savetif exportar -deflate'], 'TIFF 16');
    igual(comandosExportar(op({ formato: 'tif', bits: 8, comprimir: false }), true, DIM), ['load editado', 'savetif8 exportar'], 'TIFF 8');
    igual(comandosExportar(op({ formato: 'tif', bits: 32 }), true, DIM), ['load editado', 'savetif32 exportar -deflate'], 'TIFF 32');
    igual(comandosExportar(op({ formato: 'fit' }), true, DIM), ['load editado', 'save exportar'], 'FITS');
  },

  'lineal: estirado automático salvo en FITS; sin editar, siempre lineal'() {
    igual(comandosExportar(op({ origen: 'lineal' }), true, DIM), ['load resultado', 'autostretch -linked', 'savejpg exportar 95'], 'JPG lineal');
    igual(comandosExportar(op({ origen: 'lineal', formato: 'fit' }), true, DIM), ['load resultado', 'save exportar'], 'FITS lineal');
    igual(comandosExportar(op({ formato: 'png' }), false, DIM), ['load resultado', 'autostretch -linked', 'savepng exportar'], 'sin editado.fit');
    igual([origenReal(op({}), false), origenReal(op({}), true), seEstira(op({ formato: 'fit' }), false)], ['lineal', 'editado', false], 'origen');
  },

  'tamaño: reduce solo si es más grande, como Siril'() {
    igual(comandosExportar(op({ tamano: '2048' }), true, DIM), ['load editado', 'resample -maxdim=2048', 'savejpg exportar 95'], '2048');
    igual(comandosExportar(op({ tamano: '4096' }), true, [3000, 2000]), ['load editado', 'savejpg exportar 95'], 'no amplía');
    igual(comandosExportar(op({ tamano: '2048' }), true, null), ['load editado', 'resample -maxdim=2048', 'savejpg exportar 95'], 'sin medidas');
    igual([tamanoSalida(op({ tamano: '2048' }), DIM), tamanoSalida(op({ tamano: '2048' }), [1200, 800]),
      tamanoSalida(op({ tamano: '2048' }), [4000, 2731]), tamanoSalida(op({}), DIM)],
    [[2048, 1365], [1200, 800], [2048, 1398], [6000, 4000]], 'medidas de salida');
  },

  'nombre del archivo y tamaño en bytes'() {
    igual(nombreExportado('Pléyades', op({}), true, DIM), 'Pléyades', 'editada');
    igual(nombreExportado('Pléyades', op({ origen: 'lineal', tamano: '2048' }), true, DIM), 'Pléyades lineal 2048 px', 'lineal reducida');
    igual(nombreExportado('M42', op({ origen: 'lineal' }), false, DIM), 'M42', 'sin editar no dice lineal');
    igual(nombreExportado('M42', op({ tamano: '4096' }), true, [3000, 2000]), 'M42', 'no reducida');
    igual([tamanoArchivo(850_000), tamanoArchivo(1_234_567), tamanoArchivo(312_000_000), tamanoArchivo(10)], ['850 kB', '1,2 MB', '312 MB', '1 kB'], 'bytes');
    igual(Object.values(FORMATOS).map((f) => f.ext), ['jpg', 'png', 'tif', 'fit'], 'extensiones');
  },

  'valores que Siril no aceptaría fallan antes'() {
    falla({ formato: 'bmp' }, 'formato-desconocido');
    falla({ formato: 'tif', bits: 12 }, 'valor-no-valido');
    falla({ calidad: 101 }, 'valor-no-valido');
    falla({ calidad: 90.5 }, 'valor-no-valido');
    falla({ tamano: '999' }, 'valor-no-valido');
    falla({ origen: 'otro' }, 'valor-no-valido');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, caso] of Object.entries(casos)) {
    try {
      await caso();
      r.push({ nombre, ok: true });
    } catch (e) {
      r.push({ nombre, ok: false, error: e.message });
    }
  }
  return r;
}
