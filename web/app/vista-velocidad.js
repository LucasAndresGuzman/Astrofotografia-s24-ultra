// vista-velocidad.js — tarjeta «Velocidad» de Ajustes (H5b): mide con cuántos hilos va mejor
// Siril en este dispositivo (velocidad.js) y ofrece usarlos. iniciarVelocidad() devuelve la
// función que app.js llama al abrir Ajustes.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Con la pantalla apagada o la página en segundo plano, Android frena el navegador y la medida
// no vale: se pide que la pantalla siga encendida (Wake Lock) y, si aun así se oculta, se
// deja y se dice.
import { t, tn, locale } from './idioma.js';
import { tomasDeEjemplo } from './ejemplo.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { leerAjustes, guardarAjustes, hilosEfectivos, alCambiarAjustes, espacioLibre } from './ajustes.js';
import { ayudaFallo } from './errores.js';
import { anotarFallo } from './informe.js';
import { TOMAS, medir, recomendar, guardarMedida, leerMedida } from './velocidad.js';

export function iniciarVelocidad({ tomas = tomasDeEjemplo } = {}) {
  const $ = (x) => document.getElementById(x);
  const TRABAJO = { nombre: t('midiendo la velocidad en Ajustes'), registro: () => {}, progreso: () => {} };
  let midiendo = null;     // {motivo: null | 'cancelar' | 'oculta'}
  let texto = '';          // lo que dice el progreso
  let aviso = '';

  const maximos = () => motorActual()?.hilosMaximos ?? null;
  const seg = (ms) => t('{s} s', { s: (ms / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
  const hilosTexto = (n) => tn(n, '{n} hilo', '{n} hilos');

  function conclusion(r) {
    if (r.hilos === r.maximos) return t('Lo mejor es usarlos todos ({n}): {a}.', { n: r.maximos, a: seg(r.total) });
    if (r.gana >= 0.05) return t('Lo mejor: {hilos}, {a}. Con todos ({n}) tarda {b}.', { hilos: hilosTexto(r.hilos), a: seg(r.total), n: r.maximos, b: seg(r.todos) });
    return t('Con {hilos} tarda casi lo mismo que con todos ({n}) y el dispositivo trabaja menos.', { hilos: hilosTexto(r.hilos), n: r.maximos });
  }

  function pintar() {
    const max = maximos();
    const otro = ocupadoPor() && ocupadoPor() !== TRABAJO ? ocupadoPor() : null;
    $('velocidad-medir').disabled = !max || max < 2 || !!otro || !!midiendo;
    $('velocidad-medir').hidden = !!midiendo;
    $('velocidad-progreso').hidden = !midiendo;
    $('velocidad-texto').textContent = texto;
    $('velocidad-cancelar').disabled = !!midiendo?.motivo;
    const dice = otro ? t('El motor está ocupado: {quien}. Espera a que termine.', { quien: otro.nombre })
      : max === 1 ? t('Aquí el motor solo tiene un hilo: no hay nada que elegir.') : aviso;
    $('velocidad-aviso').textContent = dice;
    $('velocidad-aviso').hidden = !dice;

    const m = midiendo ? null : leerMedida(max);
    $('velocidad-resultado').hidden = !m || !max;
    $('velocidad-medir').textContent = m ? t('Medir otra vez') : t('Medir');
    if (!m || !max) return;
    const r = recomendar(m.filas);
    const peor = Math.max(...m.filas.map((f) => f.total));
    $('velocidad-filas').replaceChildren(...m.filas.map((f) => {
      const tr = document.createElement('tr');
      if (f.hilos === r.hilos) tr.className = 'mejor';
      const th = Object.assign(document.createElement('th'), { scope: 'row', textContent: hilosTexto(f.hilos) });
      const barra = document.createElement('td');
      barra.className = 'medida';
      barra.setAttribute('aria-hidden', 'true');
      const relleno = document.createElement('div');
      relleno.style.width = `${peor ? Math.max(2, (100 * f.total) / peor) : 0}%`;
      barra.append(relleno);
      tr.append(th, barra, Object.assign(document.createElement('td'), { className: 'cifra', textContent: seg(f.total) }));
      return tr;
    }));
    $('velocidad-conclusion').textContent = conclusion(r);
    const puesto = hilosEfectivos(leerAjustes(), max) === r.hilos;
    $('velocidad-usar').hidden = puesto;
    $('velocidad-usar').textContent = r.hilos === max ? t('Usar todos los hilos') : t('Usar {hilos}', { hilos: hilosTexto(r.hilos) });
    $('velocidad-puesto').hidden = !puesto;
  }

  function dejar(motivo) {
    if (!midiendo || midiendo.motivo) return;
    midiendo.motivo = motivo;
    motorActual()?.cancelar();
    pintar();
  }

  async function empezar() {
    const motor = motorActual(), max = maximos();
    if (!motor || !max || midiendo || !ocupar(TRABAJO)) { pintar(); return; }
    const esta = midiendo = { motivo: null };
    aviso = '';
    texto = t('Preparando las tomas de ejemplo');
    const barra = (f) => { $('velocidad-barra').style.width = `${Math.round(100 * f)}%`; };
    barra(0);
    pintar();
    const pantalla = await navigator.wakeLock?.request?.('screen').catch(() => null);
    const oculta = () => { if (document.hidden) dejar('oculta'); };
    document.addEventListener('visibilitychange', oculta);
    try {
      const fotos = await tomas(() => {}, TOMAS);
      await espacioLibre(motor);
      const filas = await medir(motor, { tomas: fotos, maximos: max, seguir: () => !esta.motivo,
        alPaso: ({ hechas, total, hilos, calentar }) => {
          barra(hechas / total);
          texto = calentar ? t('Vuelta de calentamiento (no cuenta)')
            : t('Midiendo con {hilos}: {i} de {n}', { hilos: hilosTexto(hilos), i: hechas, n: total - 1 });
          pintar();
        } });
      guardarMedida({ fecha: new Date().toISOString(), tomas: fotos.length, maximos: max, filas });
    } catch (e) {
      if (esta.motivo === 'oculta') aviso = t('La medida se paró al salir de la página o apagarse la pantalla: así no vale. Vuelve a medir y espera aquí.');
      else if (esta.motivo || e.codigo === 'cancelado') aviso = t('Medida cancelada.');
      else {
        const que = e.codigo === 'comando' ? t('Siril no pudo ejecutar «{comando}»', { comando: e.message }) : e.message;
        const ayuda = ayudaFallo({ mensaje: que, registro: e.registro ?? [], almacenamiento: motor.almacenamiento });
        aviso = `${t('No se pudo medir: {error}.', { error: que })}${ayuda ? ` ${ayuda}` : ''}`;
        anotarFallo('velocidad', que, (e.registro ?? []).slice(-6).map((x) => x.texto).join('\n'));
      }
    } finally {
      document.removeEventListener('visibilitychange', oculta);
      pantalla?.release?.().catch(() => {});
      midiendo = null;
      soltar(TRABAJO);
      pintar();
    }
  }

  $('velocidad-medir').addEventListener('click', empezar);
  $('velocidad-cancelar').addEventListener('click', () => dejar('cancelar'));
  $('velocidad-usar').addEventListener('click', () => {
    const m = leerMedida(maximos());
    if (!m) return;
    const { hilos } = recomendar(m.filas);
    guardarAjustes({ ...leerAjustes(), hilos: hilos === maximos() ? null : hilos });
  });
  alCambiar(pintar);
  alCambiarAjustes(pintar);
  pintar();
  return pintar;
}
