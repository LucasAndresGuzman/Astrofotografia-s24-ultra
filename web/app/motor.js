// motor.js — de dónde saca la interfaz el motor de Siril (bloque W10).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Una sola interfaz HTML para la web y la app: en el navegador, el motor es Siril en wasm
// (web/motor/siril.js); en la app Android (etapa D) el WebView expondrá el motor nativo como
// globalThis.SirilNativo, con la misma API (crear, ejecutar, script, escribir, leer, listar,
// borrar, cancelar y los avisos alRegistro/alProgreso).
import { MotorSiril } from '../motor/siril.js';

export function obtenerMotor(opciones = {}) {
  if (globalThis.SirilNativo) return globalThis.SirilNativo.crear(opciones);
  return MotorSiril.crear(opciones);
}
