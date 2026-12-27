# I5 · Documentación y contacto

Plan: «Guía de uso y borrador de mensaje al equipo free-astro para coordinar el port».
Hecho cuando: «Documentos en docs/».

- [Guía de uso](../guia-de-uso.md), para quien usa la app. Lo que va en negrita son textos de la
  interfaz (o énfasis declarado en la herramienta): `tools/comprobar-guia.mjs`, dentro de `tools/test-proyectos.sh`, falla si un botón cambia
  de nombre, o si falta una captura o un apartado enlazado.
- Las capturas de la guía (`docs/img/`) son recortes de `web/pruebas/capturas/movil-oscuro-*`
  (`proyecto-tomas`, `editar-deshacer`, `visor-anotado`): si cambian esas pantallas, se recortan otra vez.
- [Mensaje al equipo de Siril](../mensaje-free-astro.md): **borrador sin enviar**, con tres tickets.

## Los parches frente al Siril de hoy

Antes de ofrecer nada se compiló master `7c761ce` (25-12-2026) sin parches y se repitieron los
fallos; después, con 0006, 0014 y 0015 puestos a la vez. Nuestra base era `f33c0b2` (8-12-2026).

| Parche | En `7c761ce` |
|---|---|
| 0006 wavelet | **Sigue**, reproducido. Con el parche, bien |
| 0014 catálogos sin NOMAD | **Sigue**, reproducido. Con el parche, bien |
| 0015 platesolve de campo ancho | **Sigue**, reproducido. Con el parche, bien |
| 0010 `asinh`, 0011 `ght`, 0012 (parte de `satu`) | **Ya corregidos** por ellos: el código es otro y los tres comandos van |
| 0018 máscaras, 0019 `boxselect -clear` | **Ya corregidos** por ellos (leído en el código, sin ejecutar) |
| 0005 SPCC sin libcurl | Las llamadas que tocaba ya están protegidas; sin compilar sin libcurl |
| 0001, 0007, 0009, 0020 | El código sigue igual y el parche aplica. No dan fallo visible en un escritorio normal |
| 0012 (comando `curves`), 0017 `subsky -points=` | No existen en Siril: se ofrecen como añadidos |
| 0016 `undo`/`redo` en scripts | No se ofrece: su guía pide que cada comando no dependa de los anteriores |
| 0002–0004, 0008, 0013, 0021 | Propios de Android y WebAssembly |

- El cierre de `epf` anotado en [H5](h5-rendimiento.md) (`buffer overflow detected`) sale con nuestro
  `siril-cli` y no con el de `7c761ce`.
- **Hecho en [I4](i4-actualizaciones.md).** Lo que se sabía antes: sobre `7c761ce` no aplican 0005, 0008, 0010, 0012, 0013,
  0016, 0018 ni 0019. Sobran 0010, 0018, 0019 y la parte de `satu` de 0012; 0011 aún aplica, pero ya
  no hace falta. Los demás hay que rehacerlos. Comprobado parche a parche, no en cadena.

## Pendiente

- Nada. El usuario decidió el 2026-12-27 no enviar el mensaje por el momento. Si cambia de idea,
  antes hay que repetir los fallos con el Siril de ese día.
