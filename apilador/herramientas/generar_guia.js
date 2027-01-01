const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, LevelFormat, HeadingLevel, BorderStyle, Footer, Header, PageNumber, PageBreak,
  ExternalHyperlink
} = require('docx');

const FONT = 'Arial';
const ACCENT = '1F6F78';      // verde azulado (como la página)
const LIGHT = 'E6F2F3';
const WARN = 'FBEAEA', WARN_B = 'C0392B';
const TIP = 'FFF7DD', TIP_B = 'C99A06';
const W = 9638; // ancho útil A4 con márgenes de 2 cm (11906 - 2*1134)

// ---------- ayudantes ----------
const runs = (t, base = {}) => {
  // **negrita** dentro del texto
  const out = []; const parts = String(t).split(/(\*\*[^*]+\*\*)/g);
  for (const p of parts) {
    if (!p) continue;
    if (p.startsWith('**')) out.push(new TextRun({ text: p.slice(2, -2), bold: true, font: FONT, ...base }));
    else out.push(new TextRun({ text: p, font: FONT, ...base }));
  }
  return out;
};
const P = (t, o = {}) => new Paragraph({ children: runs(t, o.run || {}), spacing: { after: 120, line: 288 }, ...o.p });
const H1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })] });
const H2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })] });
const H3 = t => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: t, font: FONT })] });
const B = (t, lvl = 0) => new Paragraph({ numbering: { reference: 'vinetas', level: lvl }, children: runs(t), spacing: { after: 80, line: 276 } });
let numRef = 0;
const numbered = items => { const ref = 'pasos' + (numRef++ % 12); return items.map(t => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t), spacing: { after: 80, line: 276 } })); };
const box = (title, lines, fill, border) => {
  const b = { style: BorderStyle.SINGLE, size: 12, color: border };
  const cellChildren = [new Paragraph({ children: [new TextRun({ text: title, bold: true, font: FONT, color: border })], spacing: { after: 80 } }),
    ...lines.map(l => new Paragraph({ children: runs(l), spacing: { after: 60, line: 276 } }))];
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W],
    rows: [new TableRow({ cantSplit: true, children: [new TableCell({
      width: { size: W, type: WidthType.DXA }, shading: { fill, type: ShadingType.CLEAR, color: 'auto' },
      borders: { top: b, bottom: b, left: { style: BorderStyle.SINGLE, size: 36, color: border }, right: b },
      margins: { top: 120, bottom: 120, left: 200, right: 200 }, children: cellChildren
    })] })]
  });
};
const warn = (t, l) => box(t, l, WARN, WARN_B);
const tip = (t, l) => box(t, l, TIP, TIP_B);
const CK = t => new Paragraph({ children: [new TextRun({ text: '☐   ', font: 'Segoe UI Symbol', size: 24, color: ACCENT }), ...runs(t)], indent: { left: 360 }, spacing: { after: 80, line: 276 } });
const gap = () => new Paragraph({ children: [], spacing: { after: 60 } });

const table = (head, rows, widths) => {
  const brd = { style: BorderStyle.SINGLE, size: 4, color: 'BFC9CC' };
  const borders = { top: brd, bottom: brd, left: brd, right: brd };
  const cell = (t, i, isHead, shade) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA }, borders,
    shading: isHead ? { fill: ACCENT, type: ShadingType.CLEAR, color: 'auto' } : shade ? { fill: 'F4F8F8', type: ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: String(t).split('|').map(line => new Paragraph({ children: runs(line, isHead ? { bold: true, color: 'FFFFFF', size: 20 } : { size: 20 }), spacing: { after: 40, line: 264 } }))
  });
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r, k) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false, k % 2 === 1)) }))]
  });
};

// ---------- contenido ----------
const URL_APP = 'https://claude.ai/artifact/YbBXqAncDbAZSASytPN4H4';
const C = [];

// Portada
C.push(new Paragraph({ spacing: { before: 2400, after: 240 }, alignment: AlignmentType.LEFT,
  children: [new TextRun({ text: 'Guía de uso del', font: FONT, size: 40, color: '555555' })] }));
C.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: 'Apilador de imágenes', font: FONT })] }));
C.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 6 } }, spacing: { after: 360 }, children: [] }));
C.push(P('Cómo obtener las mejores fotos de la Luna, el Sol, los planetas y el cielo nocturno con el teléfono, con o sin ocular, y qué hacer en cada situación.', { run: { size: 26, color: '333333' } }));
C.push(gap());
C.push(new Paragraph({ children: [new TextRun({ text: 'Abrir el apilador: ', font: FONT, bold: true }),
  new ExternalHyperlink({ link: URL_APP, children: [new TextRun({ text: URL_APP, font: FONT, style: 'Hyperlink' })] })], spacing: { after: 200 } }));
C.push(P('Escrita para un Samsung Galaxy S24 Ultra, solo o con ocular 17×. Sirve igual para otros teléfonos: los nombres de los menús pueden cambiar un poco.', { run: { color: '555555' } }));
C.push(gap());
C.push(new Paragraph({ children: [new TextRun({ text: 'Contenido', font: FONT, bold: true, size: 28, color: ACCENT })], spacing: { before: 480, after: 120 } }));
['1. Qué hace el apilador', '2. Preparar el teléfono antes de salir', '3. Elegir el modo correcto', '4. Luna, Sol y planetas: la toma',
 '5. Luna, Sol y planetas: paso a paso en la página', '6. Cielo nocturno: la toma', '7. Cielo nocturno: paso a paso en la página',
 '8. Formatos: qué cargar y cómo guardar', '9. Recomendaciones según cada situación', '10. Solución de problemas', '11. Lista de verificación rápida']
  .forEach(t => C.push(new Paragraph({ children: [new TextRun({ text: t, font: FONT })], spacing: { after: 60 }, indent: { left: 240 } })));
C.push(new Paragraph({ children: [new PageBreak()] }));

// 1
C.push(H1('1. Qué hace el apilador'));
C.push(P('El apilador combina muchas fotos de la misma escena en una sola. Cada foto tiene ruido distinto (el «granulado») y, en la Luna, la turbulencia del aire la deforma distinto en cada instante. Al alinear y promediar muchas tomas, el ruido baja y el detalle real queda; en la Luna, además, se eligen las zonas más nítidas de cada foto.'));
C.push(B('**Todo se procesa en tu teléfono o computadora.** Las fotos no se suben a ningún servidor.'));
C.push(B('**Más tomas = mejor resultado.** Con 4 veces más tomas, el ruido baja a la mitad.'));
C.push(B('**El apilado no inventa detalle.** Recupera el que la cámara registró de verdad; por eso importa tanto cómo se saca cada foto.'));
C.push(B('Acepta hasta **200 fotos** por apilado, o videos en el modo Luna, Sol y planetas.'));
C.push(gap());
C.push(tip('Consejo', ['Si al tocar «Añadir fotos» no llega ningún archivo, abre el enlace en **Chrome** en lugar de dentro de la app de Claude. Funciona igual en la computadora.']));

// 2
C.push(H1('2. Preparar el teléfono antes de salir'));
C.push(P('Estos ajustes se hacen una sola vez en la cámara del Samsung y valen para todas las sesiones. Son los que más influyen en el resultado.'));
C.push(table(['Ajuste', 'Dónde (Samsung)', 'Qué poner y por qué'], [
  ['Optimizador de escenas', 'Cámara › Ajustes', '**Desactivado.** La inteligencia artificial retoca cada foto distinto y el apilado no puede recuperar detalle de fotos retocadas.'],
  ['Modo noche / HDR', 'Cámara › modos', '**No usarlos.** Combinan y procesan fotos por su cuenta, distinto en cada toma.'],
  ['Fotos de alta eficiencia (HEIC)', 'Cámara › Ajustes › Formatos e imagen', '**Desactivado.** El navegador no abre HEIC; con esto guarda JPG.'],
  ['Videos HEVC', 'Cámara › Ajustes › Opciones avanzadas de video', '**Desactivado** (H.264). El navegador no puede leer los videos HEVC.'],
  ['RAW (DNG)', 'Modo Pro › Ajustes › Formatos', 'Opcional: **JPEG y RAW**. Ver el apartado 8 antes de decidir.'],
  ['Resolución', 'Parte superior de la cámara', '**12 MP.** Los 50 o 200 MP pesan mucho más y no aportan en la Luna con poco aumento.'],
], [2300, 2700, 4638]));
C.push(gap());
C.push(warn('Importante: cómo pasar las fotos', [
  'Carga las fotos en la página **directamente desde el teléfono**, con «Añadir fotos» › Mis archivos › DCIM › Camera.',
  'No las pases antes por WhatsApp, el chat ni redes sociales: las achican y recomprimen, y se pierde justo el detalle fino que el apilado intenta recuperar.']));

// 3
C.push(H1('3. Elegir el modo correcto'));
C.push(P('Arriba de la página, en «Qué vas a apilar», hay dos modos. Cada uno procesa las fotos de forma muy distinta, así que elige bien antes de cargar.'));
C.push(table(['', 'Cielo nocturno', 'Luna, Sol y planetas'], [
  ['Para qué', 'Estrellas, constelaciones, Vía Láctea, paisajes nocturnos', 'Luna, Sol (con filtro), planetas, y Luna por ocular'],
  ['Qué fotos', 'Pocas tomas largas (segundos), con trípode', 'Muchas tomas cortas (fracciones de segundo) o un video'],
  ['Cantidad', '5 a 50 fotos', '50 a 200 fotos, o un video de 20 a 60 s'],
  ['Cómo alinea', 'Por las estrellas, corrigiendo el giro del cielo', 'Por el disco y por zonas (corrige la deformación del aire)'],
  ['Qué combina', 'Todas las tomas, descartando valores atípicos (aviones, satélites)', 'Solo las más nítidas en cada zona del disco'],
  ['Extras', 'Calibración (darks, flats, bias) e identificación de estrellas', 'Tandas, detalle por escalas, deconvolución, video'],
], [1700, 3969, 3969]));
C.push(gap());
C.push(tip('Regla rápida', ['Si en la foto **hay un disco brillante** (Luna, Sol o planeta), usa «Luna, Sol y planetas». Si hay **estrellas**, usa «Cielo nocturno». En el modo estrellas la Luna no se reconoce.']));

// 4
C.push(H1('4. Luna, Sol y planetas: la toma'));
C.push(H2('4.1 Ajustes de cámara (modo Pro)'));
C.push(table(['Ajuste', 'Valor recomendado', 'Motivo'], [
  ['ISO', '50 a 200', 'Menos ruido en cada toma. La Luna es muy brillante: no hace falta más.'],
  ['Velocidad', '1/250 a 1/1000 s', 'Congela la turbulencia del aire y el pulso.'],
  ['Exposición', 'Que el disco no se vea quemado', 'Mejor algo oscura que blanca: lo quemado no se recupera; lo oscuro sí.'],
  ['Enfoque', 'Manual, sobre el borde de la Luna', 'Fíjalo y no lo toques durante toda la serie.'],
  ['Zoom', 'Óptico (3× o 5×) o el ocular', 'Evita el zoom digital: amplía sin agregar detalle.'],
  ['Disparo', 'Temporizador de 2 s o control remoto', 'Tocar la pantalla mueve el teléfono.'],
], [1900, 3000, 4738]));
C.push(gap());
C.push(H2('4.2 Fotos o video'));
C.push(B('**Ráfaga de fotos:** 50 a 200 fotos seguidas. Cada foto tiene mejor calidad individual.'));
C.push(B('**Video (recomendado con turbulencia):** 20 a 60 s en 4K, o Full HD a 60 cuadros por segundo, en H.264. Da cientos de cuadros para elegir los más nítidos.'));
C.push(B('En la página, «Cuadros a extraer de cada video» va de 30 a 400 (200 por defecto). Más cuadros = mejor selección, pero más memoria y más tiempo.'));
C.push(H3('Cómo grabar el video para apilar'));
C.push(table(['Ajuste', 'Recomendación', 'Por qué'], [
  ['Tamaño de la Luna', 'Zoom óptico de **5× o 10×**, o el ocular. Que la Luna ocupe **al menos un tercio del ancho** de la pantalla.', 'Con la Luna chica hay pocos píxeles con detalle: el apilado quita ruido, pero no puede mostrar cráteres que no se registraron.'],
  ['Resolución', '**4K a 30 cuadros por segundo**, o Full HD a 60.', 'Más píxeles sobre la Luna = más detalle para recuperar.'],
  ['Formato', '**H.264**: desactiva «Videos HEVC» en las opciones avanzadas de video.', 'El navegador no puede leer HEVC.'],
  ['Modo', '**Pro video**: ISO 50–200, velocidad **1/250 s o más rápida**, enfoque manual.', 'Cada cuadro sale más nítido y con la misma exposición.'],
  ['Soporte', 'Teléfono **apoyado o en trípode**.', 'La página corrige el pulso, pero un teléfono quieto da cuadros más nítidos.'],
  ['Duración', '**20 a 40 segundos.**', 'Da cientos de cuadros para elegir los mejores momentos del aire.'],
  ['Archivo', 'Carga el **video original** desde Mis archivos, no el reenviado.', 'WhatsApp y el chat lo achican y lo comprimen mucho.'],
], [1800, 4300, 3538]));
C.push(gap());
C.push(H3('Cómo procesarlo en la página'));
C.push(B('**Cuadros a extraer de cada video:** 200 (por defecto). Con videos largos (más de 30 s) puedes subirlo a **400**: mejora un poco la selección, pero tarda el doble.'));
C.push(B('**Usar las tomas más nítidas:** entre **10 % y 25 %**.'));
C.push(B('**Tamaño del resultado:** deja «Original» si la Luna sale chica en el video. 1,5× o 2× solo ayudan con una Luna grande, buen enfoque y video en 4K.'));
C.push(gap());
C.push(tip('Lo que mostró una prueba con un video real', [
  'Video a pulso de 20 s, con la Luna de unos 190 px de diámetro, recibido por chat en 1280×720 y muy comprimido (2,4 Mbps).',
  'La página encontró y centró la Luna en todos los cuadros, aunque se movía unos 40 px entre cuadros, y apiló 200 cuadros en unos 24 segundos. El resultado eliminó el ruido de colores y los bloques de compresión.',
  'Con 120 o 200 cuadros, con el 10, 25 o 50 % de las tomas y con el resultado al doble de tamaño, el resultado fue casi igual: **el límite era el video** (Luna chica y compresión), no los ajustes. Con la Luna al doble de tamaño y el video original en 4K, el apilado tiene mucho más detalle para recuperar, como los cráteres grandes.']));
C.push(H2('4.3 Con el ocular (17×)'));
C.push(B('Usa un **adaptador** para que el teléfono quede centrado y quieto sobre el ocular. Sin zoom digital.'));
C.push(B('Enfoca con la rueda del binocular o telescopio, mirando la pantalla ampliada.'));
C.push(B('Si se ve un círculo oscuro alrededor (viñeteo), está bien: el apilador solo usa el disco.'));
C.push(B('Mantén la Luna lejos del borde del círculo: cerca del borde la imagen se deforma más.'));
C.push(H2('4.4 Una serie por vez'));
C.push(P('Las tomas de otra noche o separadas por más de 10 minutos se tratan como **otra sesión**, porque cambian la fase, la libración y el color. Si en la misma sesión cambias la exposición, el zoom o la posición, el apilador lo detecta como **tandas** (ver 5.3). Aun así, lo ideal es no tocar nada durante la serie.'));
C.push(H2('4.5 El Sol'));
C.push(warn('Peligro: el Sol daña la vista y el sensor al instante', [
  'Solo con un **filtro solar certificado (ISO 12312-2)** puesto **delante** del lente o del ocular, nunca detrás.',
  'Nunca mires el Sol por el ocular ni por la pantalla sin filtro, ni siquiera un momento.',
  'En la página, en «Modo», elige «Sol (naranja)» para el color típico de las fotos solares.']));
C.push(H2('4.6 Planetas'));
C.push(P('Con el teléfono solo, los planetas se ven como un punto o un disco muy chico. Para ver bandas de Júpiter o anillos de Saturno hace falta un **telescopio** y muchas tomas, mejor en video. El apilador detecta el disco chico y amplía el cuadro de trabajo automáticamente.'));

// 5
C.push(H1('5. Luna, Sol y planetas: paso a paso en la página'));
C.push(...numbered([
  'Arriba, elige **«Luna, Sol y planetas»**.',
  'En **1 · Fotos o video**, toca «Añadir fotos o video» y elige las fotos o el video desde Mis archivos.',
  'Revisa las miniaturas. Si mezclaste noches distintas, aparece **«Sesión»** en el paso 3 para elegir cuál apilar.',
  'En **3 · Alinear y apilar**, deja los valores por defecto la primera vez y toca **«Alinear y apilar»**.',
  'Mira el resultado y usa **«Comparar»** para verlo junto a una toma sola, y **«Ampliar 1:1»** para revisar el detalle.',
  'En **4 · Ajustes**, ajusta el detalle, el tono y el color (ver 5.4).',
  'En **6 · Guardar**, elige el formato y toca «Guardar imagen».']));
C.push(H2('5.1 Opciones de «Alinear y apilar»'));
C.push(table(['Opción', 'Por defecto', 'Cuándo cambiarla'], [
  ['Usar las tomas más nítidas', '25 %', '**Bájala (10–15 %)** con mucha turbulencia y muchas tomas (más de 100). **Súbela (40–60 %)** con pocas tomas o aire estable: menos ruido.'],
  ['Prioridad: suavidad ↔ definición', '70 %', 'Con 70–100 %, el detalle fino y medio sale de la **toma más nítida** de cada zona y los tonos, del promedio de todas: el resultado conserva la definición de tu mejor foto. Bájalo (30–50 %) solo si ves grano con video muy comprimido o DNG con ruido. En 0 % es el promedio de antes, más suave.'],
  ['Alinear por zonas', 'Activado', 'Déjalo activado: corrige la deformación del aire. Desactívalo solo para comparar.'],
  ['Elegir las tomas más nítidas en cada zona', 'Activado', 'Déjalo activado: cada parte de la Luna usa sus mejores tomas.'],
  ['Tamaño de las zonas', 'Automático', '**Chicas** con mucha turbulencia y Luna grande; **grandes** con pocas tomas, mucho ruido o Luna chica.'],
  ['Alinear los canales de color', 'Activado', 'Quita los bordes azules y rojos que agrega la atmósfera cuando la Luna está baja.'],
  ['Tamaño del resultado', 'Original', '1,5× o 2× solo con **muchas tomas** (más de 100) y buen enfoque: así el detalle extra es real.'],
  ['Si hay tandas distintas', 'Apilar cada tanda y combinarlas', 'Ver 5.3.'],
], [2600, 1700, 5338]));
C.push(gap());
C.push(H2('5.2 Leer las miniaturas'));
C.push(P('Después de apilar, debajo de cada miniatura aparece un texto:'));
C.push(B('**nitidez 100 %** es la toma más nítida; las demás se comparan con ella.'));
C.push(B('**El giro (por ejemplo 0,5°) y la escala (×1,01)** muestran cuánto se corrigió cada toma.'));
C.push(B('**«solo en algunas zonas»**: esa toma se usó solo donde estaba nítida.'));
C.push(B('**«descartada: no se pudo alinear bien»** o **«no usada»**: no entró al resultado. Si son muchas, revisa el apartado 10.'));
C.push(H2('5.3 Tandas'));
C.push(P('Si en la misma sesión cambiaste la exposición, el zoom o la posición del teléfono, el apilador separa las fotos en **tandas**. Alinea y apila cada tanda por separado, corrige el giro y la escala entre ellas y luego las combina, dando más peso a la tanda más nítida en cada zona.'));
C.push(table(['Opción', 'Qué hace', 'Cuándo usarla'], [
  ['Apilar cada tanda y combinarlas', 'Usa todas las fotos; cada zona con la tanda que tiene mejor detalle', '**Casi siempre.** Una tanda mala recibe poco peso y no empeora el resultado.'],
  ['Mostrar primero la mejor tanda', 'Igual, pero muestra primero la tanda más nítida sola', 'Si una tanda es claramente peor (nubes, desenfoque).'],
  ['No separar en tandas', 'Trata todo como una sola serie', 'Solo si estás seguro de que no cambiaste nada.'],
], [2600, 3400, 3638]));
C.push(gap());
C.push(P('En **4 · Ajustes › Resultado** puedes ver y guardar cada tanda por separado o la combinación.'));
C.push(H2('5.4 Ajustes recomendados'));
C.push(H3('Detalle por escalas'));
C.push(P('El apilado sale suave pero con poco ruido: aquí aparece el detalle. Sube el **detalle fino** y el **detalle medio** de a poco, mirando en «Ampliar 1:1».'));
C.push(B('Con «Prioridad: definición» alta, el detalle ya viene de la toma más nítida: **no hace falta subir mucho el realce**. Los valores por defecto son suaves a propósito.'));
C.push(B('Si aparecen **halos claros u oscuros** en el borde de la Luna o alrededor de los cráteres, te pasaste: baja el detalle fino.'));
C.push(B('Si aparece **granulado**, sube «Reducir el ruido fino».'));
C.push(B('Con pocas tomas (menos de 30), sé más moderado: hay más ruido para realzar.'));
C.push(H3('Deconvolución'));
C.push(P('Corrige un desenfoque parejo. Empieza con pocas pasadas y un desenfoque bajo. Sirve sobre todo con muchas tomas y buen enfoque; con fotos ruidosas genera grumos.'));
C.push(H3('Tono y color'));
C.push(B('**Brillo y punto negro:** el cielo debe quedar negro, pero sin «comerse» la zona oscura cerca del terminador (la línea entre día y noche lunar).'));
C.push(B('**Color: natural ↔ neutro:** 70 % por defecto, un gris apenas cálido como se ve a simple vista. 100 % es gris neutro; más bajo conserva el tono cálido de la toma (Luna cerca del horizonte).'));
C.push(B('**Saturación:** súbela para mostrar los colores reales del suelo lunar (azulados y ocres). Con «Blanco y negro» se ve más el detalle.'));

// 6
C.push(H1('6. Cielo nocturno: la toma'));
C.push(table(['Ajuste', 'Valor recomendado', 'Motivo'], [
  ['Soporte', 'Trípode firme, temporizador de 2 s', 'Cualquier movimiento arruina las estrellas.'],
  ['Modo', 'Pro, con ISO, tiempo y enfoque fijos', 'Todas las tomas deben ser iguales.'],
  ['ISO', '800 a 3200', 'Equilibrio entre ruido y señal; el apilado baja el ruido.'],
  ['Tiempo', '10 a 20 s con el lente principal', 'Con más tiempo, las estrellas se estiran en trazos por la rotación de la Tierra. Con zoom, usa menos tiempo.'],
  ['Enfoque', 'Manual, en infinito, ajustado sobre una estrella brillante', 'Amplía la pantalla y busca el punto más chico.'],
  ['Cantidad', '30 a 100 tomas seguidas, o más', 'Más tomas = menos ruido: con 25 baja a la quinta parte y con 100, a la décima. 5 es el mínimo útil.'],
  ['Encuadre', 'Mucho cielo y poco primer plano, sin luces fuertes en cuadro', 'El primer plano se combina aparte; las luces directas (faroles, aleros iluminados) dejan reflejos.'],
  ['Durante la serie', 'No toques el teléfono ni cambies el zoom', 'Si lo mueves, el apilador lo corrige, pero pierdes bordes y puede quedar alguna toma movida.'],
  ['Al enviarlas', 'Las fotos originales, sin recortar', 'El apilador acepta recortes de distinto tamaño, pero el resultado abarca solo la zona común.'],
], [1900, 3300, 4438]));
C.push(gap());
C.push(H2('6.1 Calibración (opcional, pero mejora mucho)'));
C.push(P('Las tomas de calibración corrigen defectos del sensor y del lente. Hazlas con la **misma cámara, ISO y tamaño de imagen** que las fotos del cielo.'));
C.push(table(['Tipo', 'Cómo hacerlas', 'Qué corrigen'], [
  ['Darks (10–20)', 'Lente tapado (dedo y una tela oscura), mismo ISO y tiempo que las fotos, a la misma temperatura', 'Píxeles calientes y brillo térmico'],
  ['Flats (10–20)', 'Sin tocar el enfoque: tela blanca tensa sobre el lente y una pantalla blanca detrás, imagen gris media', 'Viñeteo (esquinas oscuras) y manchas de polvo'],
  ['Bias o dark flats (10–20)', 'Lente tapado, mismo ISO, velocidad más rápida (o la misma que los flats)', 'Se restan de los flats'],
], [2300, 4738, 2600]));
C.push(gap());
C.push(B('Los darks sirven para otra noche solo con el mismo ISO, tiempo y una temperatura parecida.'));
C.push(B('Los flats se repiten si cambias el enfoque o limpias el lente.'));
C.push(B('No gires el teléfono entre tomas: la calibración solo se aplica a fotos con la misma orientación.'));

// 7
C.push(H1('7. Cielo nocturno: paso a paso en la página'));
C.push(...numbered([
  'Arriba, elige **«Cielo nocturno»**.',
  'En **1 · Fotos**, añade las fotos del cielo.',
  'En **2 · Calibración**, si las tienes, añade darks, flats y bias. Si un contador dice «otro tamaño» en rojo, esas tomas no coinciden y se ignoran.',
  'En **3 · Alinear y apilar**, deja «Alineación: Automática» y «Combinación: Rechazo sigma», y toca «Alinear y apilar».',
  'En **4 · Ajustes**, ajusta el fondo, el estirado y el color.',
  'En **5 · Identificar estrellas**, toca «Identificar estrellas» para ver nombres y constelaciones.',
  'En **6 · Guardar**, guarda la imagen; con identificación, usa «Guardar con identificación de estrellas».']));
C.push(H2('7.1 Opciones de alineación y combinación'));
C.push(table(['Opción', 'Cuándo usarla'], [
  ['Alineación automática', 'Casi siempre.'],
  ['Estrellas que elijo en el visor', 'Si la automática falla (pocas estrellas, nubes, mucho paisaje). Marca 3 o 4 estrellas nítidas, no saturadas y lejos entre sí, por ejemplo cerca de las esquinas.'],
  ['Imagen completa (sin giro)', 'Tomas muy cortas o con poco movimiento del cielo.'],
  ['Rechazo sigma', '**Recomendado.** Quita aviones, satélites y píxeles calientes sueltos.'],
  ['Media simple', 'Con muy pocas tomas (menos de 5).'],
  ['Descartar las tomas menos nítidas', 'Si algunas tomas salieron movidas o con nubes.'],
  ['Corregir perspectiva y distorsión', 'Gran angular o sesiones largas (más de 15 min).'],
  ['Primer plano nítido', '**Activada por defecto.** Techos, árboles o postes se detectan solos: se combinan aparte, sin seguir a las estrellas, para que no queden corridos ni confundan el centrado.'],
  ['Interpolación bicúbica', 'Conserva más detalle (por defecto). Bilineal: más suave.'],
  ['Resolución de trabajo', '«Equilibrada» (2400 px) por defecto. «Rápida» si el teléfono va lento; «Alta» u «Original» en la computadora.'],
], [3300, 6338]));
C.push(gap());
C.push(H2('7.2 Ajustes del cielo'));
C.push(B('**Eliminar gradiente del fondo:** quita el resplandor de las luces de la ciudad o de la Luna. Súbelo si un lado del cielo es más claro.'));
C.push(B('**Neutralizar el color del fondo:** el cielo queda gris oscuro en vez de naranja.'));
C.push(B('**Estirado:** realza estrellas débiles y la Vía Láctea. Si el ruido se vuelve molesto, bájalo o sube «Reducción de ruido».'));
C.push(B('**Punto negro:** oscurece el cielo; no lo subas tanto que desaparezcan las estrellas débiles.'));
C.push(H2('7.3 Identificar estrellas'));
C.push(P('Reconoce las estrellas brillantes con un catálogo incluido en la página y dibuja nombres, constelaciones y planetas. Funciona con campos de 8° a 120° (lente principal o gran angular). Para que ubique bien los planetas y la Luna, completa la **fecha y hora de la toma** y la zona horaria; la latitud y longitud son opcionales.'));

// 8
C.push(H1('8. Formatos: qué cargar y cómo guardar'));
C.push(H2('8.1 Qué cargar'));
C.push(table(['Formato', 'Recomendación'], [
  ['JPG del teléfono (12 MP)', '**La opción más práctica.** Buena calidad, carga rápida, poca memoria.'],
  ['DNG (RAW)', 'Más información en teoría, pero archivos de 20 a 25 MB que cargan más lento. El DNG del S24 Ultra es «lineal» (ya revelado por el teléfono). Pruébalo y compara con el JPG de la misma serie.'],
  ['PNG / WebP', 'Bien, por ejemplo si exportas desde otro programa.'],
  ['Video MP4 / WebM (H.264, VP9, AV1)', 'Ideal para la Luna y los planetas con turbulencia. No HEVC.'],
  ['HEIC, CR2, NEF, ARW…', '**No se abren.** Desactiva HEIC o convierte los RAW de marca a DNG.'],
], [3000, 6638]));
C.push(gap());
C.push(tip('Sobre los DNG', [
  'Después de cargar DNG, aparece debajo de la guía una línea gris que empieza con **«RAW:»**: es un diagnóstico del archivo (modelo, compresión, niveles, si encontró el disco).',
  'Si un apilado con DNG falla, haz una captura de esa línea y de las miniaturas: con eso se puede saber qué pasa.',
  'Si la línea muestra «Pt» alto (por ejemplo 8), el teléfono guardó pocos tonos y conviene usar el JPG.']));
C.push(H2('8.2 Cómo guardar'));
C.push(table(['Formato', 'Para qué', 'Detalles'], [
  ['JPG', 'Compartir y ver en cualquier lugar', 'Liviano. 8 bits.'],
  ['PNG', 'Guardar sin pérdida de calidad', 'Más pesado que JPG. 8 bits.'],
  ['DNG', 'Seguir editando en Lightroom o Snapseed', 'DNG lineal de 16 bits con los ajustes de la página. Mucho más margen para editar. Pesa bastante (8 a 50 MB); algunas galerías no lo muestran.'],
], [1500, 3200, 4938]));
C.push(gap());
C.push(P('Si quieres editar desde cero en otro programa, toca «Restablecer ajustes» antes de guardar en DNG. Apilar DNG de mosaico (no lineales) también da un DNG lineal: al apilar, el mosaico del sensor deja de existir, y es el mismo tipo de archivo que entregan los programas de astrofotografía.'));

// 9
C.push(H1('9. Recomendaciones según cada situación'));
C.push(P('Encuentra tu caso en la tabla y aplica la recomendación. Si hay varias, empieza por la primera.'));
C.push(H2('9.1 Luna, Sol y planetas'));
C.push(table(['Situación', 'Qué hacer'], [
  ['Luna con el teléfono solo', 'Zoom óptico 5×, 12 MP, ISO 50–100, 1/500 s. Ráfaga de 100 fotos o video. «Usar las tomas más nítidas» 25 %.'],
  ['Luna con ocular 17×', 'Adaptador firme, sin zoom digital, enfoque con la rueda del ocular. Video de 30–60 s. Zonas «Automático» o «Chicas».'],
  ['La Luna «hierve» (mucha turbulencia)', 'Más tomas o video largo; «Usar las tomas más nítidas» 10–15 %; zonas chicas. Mejor fotografiar cuando la Luna esté alta, lejos de techos y asfalto caliente.'],
  ['Luna baja en el horizonte', 'Activa «Alinear los canales de color». Espera a que suba si puedes: atraviesa menos aire.'],
  ['Neblina o nubes finas', 'Saca más tomas para tener margen. Las tomas brumosas quedan con baja nitidez y se descartan solas. Si las nubes vienen y van, son una tanda aparte.'],
  ['Cambiaste exposición o zoom durante la serie', '«Apilar cada tanda y combinarlas». Revisa en «Resultado» cada tanda sola.'],
  ['El resultado se ve con grano o menos nítido que la mejor foto', '«Prioridad: definición» en 70–100 % y realce suave (detalle muy fino 25 %, fino 50 %). Si hay grano, baja el detalle muy fino antes que la definición.'],
  ['Pocas tomas (menos de 20)', '«Usar las tomas más nítidas» 50–100 %; zonas grandes; detalle por escalas moderado.'],
  ['Muchas tomas (más de 150) o video', '10–20 %; «Tamaño del resultado» 1,5× si el enfoque es bueno.'],
  ['Video con la Luna chica', 'Vuelve a grabar con zoom óptico 5× o 10× (o el ocular), en 4K y en Pro video. En la página: 200 cuadros, 10–25 %, tamaño «Original».'],
  ['Disco quemado (blanco sin detalle)', 'No se recupera: repite con menos exposición o más velocidad.'],
  ['Fase muy fina (Luna creciente)', 'Expón para la parte iluminada; el cielo cerca del terminador tiene poca luz: más tomas.'],
  ['Luna llena', 'Tiene poco relieve visible: baja la exposición y sube el detalle medio para resaltar los mares.'],
  ['Planeta con telescopio', 'Video, cuantos más cuadros mejor (200); 5–10 %; tamaño del resultado 1,5×.'],
], [3300, 6338]));
C.push(gap());
C.push(H2('9.2 Cielo nocturno'));
C.push(table(['Situación', 'Qué hacer'], [
  ['Cielo oscuro, lejos de la ciudad', 'ISO 1600–3200, 15–20 s, 20–40 tomas. Estirado alto para la Vía Láctea.'],
  ['Ciudad con contaminación lumínica', 'ISO 800, 10 s, más tomas. «Eliminar gradiente» alto y «Neutralizar el color del fondo».'],
  ['Estrellas con trazos', 'Baja el tiempo de exposición (con zoom, mucho menos). Sube el ISO o saca más tomas para compensar.'],
  ['Paisaje o edificios en cuadro', 'Deja activada «Primer plano nítido». El resultado indica qué porcentaje de la imagen detectó como primer plano.'],
  ['«descartada: estrellas movidas o desenfocadas»', 'Esa toma tenía estrellas mucho más grandes que las demás (se movió el teléfono o falló el enfoque). Se deja afuera sola para no empastar el resultado.'],
  ['Fotos recortadas a mano', 'Se aceptan aunque tengan distinto tamaño o escala, pero conviene enviar las originales.'],
  ['La alineación automática falla', 'Pocas estrellas o nubes: usa «Estrellas que elijo en el visor» con 3–4 estrellas lejanas entre sí.'],
  ['Aviones o satélites en algunas tomas', '«Rechazo sigma» los quita si aparecen en pocas tomas.'],
  ['Esquinas oscuras o manchas de polvo', 'Haz flats en la misma sesión, sin tocar el enfoque.'],
  ['Puntos de colores fijos', 'Son píxeles calientes: haz darks y deja «Corregir los píxeles calientes» activado.'],
  ['Sesión larga o gran angular', 'Activa «Corregir perspectiva y distorsión del lente».'],
], [3300, 6338]));
C.push(gap());
C.push(H2('9.3 Rendimiento del teléfono'));
C.push(table(['Situación', 'Qué hacer'], [
  ['El apilado va muy lento o se traba', 'Resolución de trabajo «Rápida»; menos fotos (las mejores 50–100); menos cuadros de video; JPG en lugar de DNG.'],
  ['La página se recarga sola a mitad de camino', 'Falta memoria: cierra otras apps y pestañas; usa menos fotos o JPG.'],
  ['Series grandes (más de 100 DNG)', 'Mejor en la computadora: el mismo enlace funciona en el navegador.'],
], [3300, 6338]));

// 10
C.push(H1('10. Solución de problemas'));
C.push(table(['Síntoma', 'Causa probable', 'Solución'], [
  ['Al añadir fotos no pasa nada', 'El selector de la app no entrega los archivos', 'Abre el enlace en Chrome.'],
  ['«Formato HEIC/HEIF»', 'Fotos de alta eficiencia activadas', 'Desactívalas en la cámara o compártelas como JPG.'],
  ['El video no abre', 'Grabado en HEVC', 'Desactiva «Videos HEVC» y vuelve a grabar.'],
  ['«No se encontró el disco»', 'Luna cortada por el borde, quemada, muy chica o fondo claro; o el modo equivocado', 'Revisa que esté en «Luna, Sol y planetas». Con DNG, revisa la línea «RAW:».'],
  ['Borde doble o «fantasma»', 'Mezcla de sesiones o tandas sin separar', 'Elige una sola «Sesión»; usa «Apilar cada tanda y combinarlas».'],
  ['Muchas tomas «descartadas»', 'Tomas movidas, desenfocadas o muy distintas', 'Saca más tomas con apoyo firme; revisa el enfoque.'],
  ['«descartada: su detalle no coincide con el de las demás tomas»', 'El teléfono retocó esa foto distinto (aspecto «pintado», amarillento) o es un cuadro defectuoso del video', 'Es normal: se descarta para que no arruine el resultado. Desactiva el Optimizador de escenas para que no pase.'],
  ['Bordes de color en la Luna', 'Dispersión de la atmósfera', 'Activa «Alinear los canales de color».'],
  ['Halos alrededor de la Luna o cráteres', 'Demasiado detalle por escalas o deconvolución', 'Baja el detalle fino y las pasadas.'],
  ['Resultado oscuro o negro con DNG', 'Archivo RAW con un formato no reconocido', 'Captura de la línea «RAW:» y de las miniaturas; mientras tanto, usa JPG.'],
  ['Las fotos que envío se ven chicas', 'La app que usaste las comprimió', 'Cárgalas directo desde Mis archivos.'],
  ['El video apilado tiene poco detalle aunque se alineó bien', 'Luna muy chica en el cuadro o video recomprimido (por ejemplo 1280×720 por WhatsApp)', 'Graba con más zoom y en 4K, y carga el video original.'],
  ['El DNG guardado no se ve en la galería', 'La galería no lee DNG lineales', 'Ábrelo con Lightroom o Snapseed.'],
], [2700, 3300, 3638]));

// 11
C.push(new Paragraph({ children: [new PageBreak()] }));
C.push(H1('11. Lista de verificación rápida'));
C.push(H3('Antes de salir'));
['Optimizador de escenas, HEIC y HEVC desactivados.', 'Batería cargada y espacio libre (un video 4K de 60 s ocupa unos 400 MB).', 'Trípode, adaptador del ocular y temporizador o control remoto.']
  .forEach(t => C.push(CK(t)));
C.push(H3('Durante la toma'));
['Modo Pro, ISO bajo (Luna) o fijo (cielo), enfoque manual fijado.', 'La Luna sin zonas quemadas.', 'Una serie sin tocar nada; si cambias algo, empieza otra serie.', 'Muchas tomas o un video: siempre más de las que crees necesarias.', 'Video: 4K, «Pro video», zoom óptico 5× o 10×, 20 a 40 s, teléfono apoyado.', 'Sol: filtro certificado delante del lente, siempre.']
  .forEach(t => C.push(CK(t)));
C.push(H3('En la página'));
['Modo correcto arriba.', 'Fotos y videos cargados desde Mis archivos, no reenviados.', 'Video: «Cuadros a extraer» en 200 y «Usar las tomas más nítidas» entre 10 % y 25 %.', 'Primer apilado con los valores por defecto; después, ajustar.', 'Revisar con «Comparar» y «Ampliar 1:1».', 'Guardar en JPG para compartir y en DNG para editar.']
  .forEach(t => C.push(CK(t)));

// ---------- documento ----------
const pasosCfg = [...Array(12).keys()].map(i => ({ reference: 'pasos' + i, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } }, run: { font: FONT, bold: true, color: ACCENT } } }] }));
const doc = new Document({
  creator: 'Apilador de imágenes', title: 'Guía de uso del Apilador de imágenes', description: 'Guía de uso y recomendaciones',
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { font: FONT, size: 64, bold: true, color: ACCENT }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 34, bold: true, color: ACCENT }, paragraph: { spacing: { before: 480, after: 180 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 27, bold: true, color: '264653' }, paragraph: { spacing: { before: 300, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 23, bold: true, color: '333333' }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ]
  },
  numbering: { config: [
    { reference: 'vinetas', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } },
      { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1080, hanging: 300 } } } }] },
    ...pasosCfg] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } }, titlePage: true },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'Guía de uso del Apilador de imágenes', font: FONT, size: 16, color: '888888' })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: '888888' })] })] }) },
    children: C
  }]
});
Packer.toBuffer(doc).then(b => { fs.writeFileSync(process.argv[2], b); console.log('ok', b.length) });
