# H4 · Consola y scripts

**Hecho cuando:** ejecuta un script escrito a mano. ✅

Pantalla nueva, `#/consola/<proyecto>`: se abre desde un proyecto («Consola») o desde Ajustes. En
pantallas anchas (DeX, tableta) el editor queda a la izquierda y la consola a la derecha.

## Script

| Qué | Cómo |
|---|---|
| Ejecutar | botón o Ctrl + Intro; línea a línea, y para en el primer fallo |
| Revisión previa | comandos que no existen (con sugerencia), que solo hay en el escritorio o a los que les faltan datos: no empieza y dice la línea |
| En marcha | la línea actual marcada, progreso y Cancelar |
| Al acabar | los archivos que escribió, para descargar, y la imagen si hay JPG o PNG |
| `resultado.fit` | si el script lo escribe, se prepara la vista previa: el visor y Editar lo abren como si viniera de «Procesar» |
| Abrir | en blanco, el que usa «Procesar» para ese proyecto, los guardados o un `.ssf` del dispositivo |
| Guardar | en el navegador (`scripts/`) o descargado. Lo que se escribe no se pierde al recargar |

## Consola

- Un comando cada vez; la imagen cargada y la carpeta siguen de uno a otro.
- Tab completa comandos, opciones (salen del uso que da Siril) y archivos. En el teléfono, las
  sugerencias se tocan. Las flechas ↑ ↓ traen los comandos de antes.
- Debajo, qué hace el comando y cómo se usa. Siril trae la ayuda en inglés (en español hay 22 de 225
  descripciones): hay resúmenes propios de los más usados en `comandos-es.js`.
- `ls` y `clear` los hace la página: en Siril son del escritorio.

## Cómo funciona

- `consola.js`: leer un script como Siril (también sus comillas), revisarlo, completar, historial.
- `comandos-siril.js`: los 227 comandos, con uso y descripción. Lo genera `tools/comandos-siril.py` del
  código con parches; `test-proyectos.sh` comprueba que esté al día. Se carga al abrir la pantalla.
- **El motor es de todas las pantallas.** Cuando otra lo toma, la consola antes cierra su imagen y
  devuelve los ajustes que cambiaron sus comandos (`setext`, `set16bits`, `setcompress`, `setcpu`…).
  Los compara con `get -a`, y solo manda lo que cambió.

## Fallos que aparecieron

- **`exit` colgaba el motor**: en siril-cli cierra el programa, y en wasm dejaba el worker sin
  responder. En un script, ahora lo acaba; en la consola, avisa.
- **`boxselect -clear` no hacía nada sin interfaz** (parche 0019). La selección seguía puesta con
  otras imágenes, así que un script podía cambiar lo que medía Editar.
- `start_ls` bloquea los demás comandos y `pyscript` necesita Python: no se dejan ejecutar.

## Prueba

`tools/test-consola-web.sh`, con el motor real:

- Teclea un script que convierte, alinea y apila 8 tomas, y siril-cli ejecuta el mismo texto. El 99 %
  de los píxeles coincide a 1,4·10⁻⁶. En el 0,17 % una toma cae al otro lado del umbral de rechazo,
  como ya se midió en W8: como mucho 1,1·10⁻³, cinco veces menos que el ruido.
- Con una falta no empieza; si falla, dice la línea; se puede cancelar; `exit` no cierra el motor.
- Tras un script que cambia cinco ajustes y deja una selección, Editar encuentra el motor como estaba.

`tools/capturas-web.sh`: el recorrido con el motor simulado en los cinco combinados, en inglés, y en
los tamaños de ventana de H1 y H2.

Las capturas de las otras pantallas sirvieron para ver un fallo de este bloque antes de publicarlo: la
consola usaba la clase `.sugerencias`, que ya era de Astrometría, y le cambiaba la lista de objetos.

## Límites

- Sin colores de sintaxis en el editor.
- Con una selección que se sale de la imagen (cargar otra más pequeña después de `boxselect`), `stat`
  lee fuera de la imagen: es de Siril y no está arreglado.
- 👤 Falta probarlo en DeX con teclado de verdad.
