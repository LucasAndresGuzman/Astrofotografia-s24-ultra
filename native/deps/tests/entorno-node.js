// --pre-js para pruebas en Node: copia al programa wasm las variables de entorno que
// necesita (Emscripten no hereda process.env). Requiere -sEXPORTED_RUNTIME_METHODS=ENV.
Module.preRun = (Module.preRun || []).concat(() => {
  if (typeof process === 'undefined') return;
  for (const k of ['FONTCONFIG_FILE', 'FONTCONFIG_PATH', 'G_MESSAGES_DEBUG', 'LANG']) {
    if (process.env[k] !== undefined) Module.ENV[k] = process.env[k];
  }
});
