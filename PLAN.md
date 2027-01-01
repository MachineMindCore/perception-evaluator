# Plan de ejecución · Percepción de tweets

## Objetivo

Herramienta estática en GitHub Pages para evaluar lectores expuestos a 10 tweets aleatorios, registrando una sesión independiente por evaluado con: datos demográficos (nombre, país, edad), tiempos de lectura, sentimiento percibido y acuerdo con la afirmación. Los datos deben poder exportarse para un paper, usando la menor infraestructura posible fuera de GitHub.

## Decisiones tomadas (valores por defecto al no haber respuestas cerradas)

| Tema | Decisión | Dónde se cambia |
|---|---|---|
| Idioma | Interfaz y banco demo en español | `js/config.js` / `data/tweets.json` |
| Almacenamiento | Modo descarga JSON/CSV + archivo local por defecto; integración opcional con Google Apps Script (Sheet + JSON en Drive) | `CONFIG.storage` |
| Sentimiento | Escala ordinal de 7 puntos: −3 (muy negativo) a +3 (muy positivo) | `CONFIG.scales.sentiment` |
| Acuerdo | Escala simétrica de 5 puntos: −2 (muy en desacuerdo) a +2 (muy de acuerdo), con 0 = «Ni de acuerdo ni en desacuerdo» | `CONFIG.scales.agreement` |
| Percepción temporal | Tiempo objetivo de lectura (`read_ms`, pausado si la pestaña se oculta). Sin pregunta de estimación subjetiva | — |
| Estímulos | 1 tweet al azar desde `data/tweets.json` por ahora (para iterar rápido); el objetivo del estudio es 10 tweets al azar sin repetición; semilla y selección guardadas siempre | `CONFIG.tweetsPerSession` |
| Selectores de valoración | Sentimiento (−3..+3, 7 casillas) y acuerdo (−2..+2, 5 casillas) usan la misma fila de opciones; debajo, categoría extrema izquierda y derecha en negrita, y categoría central en gris («Neutral» / «Ni de acuerdo ni en desacuerdo») | `js/app.js`, `assets/styles.css` |
| Práctica | 1 tweet de práctica antes de la prueba (no se guarda en `responses`) | `CONFIG.practice` |
| Demografía | Nombre obligatorio, país en lista, edad entera 18–99 | `CONFIG.demographics` |
| Recolección de tweets | Herramienta estática `collector.html` + banco demo de 24 tweets para reemplazar | `data/tweets.json` |
| Issues de GitHub | Descartado por exposición de token / complejidad; se eligió Apps Script | — |

## Fases

- [x] **Fase 0 · Entorno**: verificar `gh`, git y Python; repo local vacío.
- [x] **Fase 1 · Estructura y banco**: `data/tweets.json` con 24 tweets demo originales y etiquetados; `js/config.js`, `js/countries.js`.
- [x] **Fase 2 · App evaluadora**: consentimiento → demografía → instrucciones → práctica → 10 rondas lectura/valoración → cierre con envío o descarga; autoguardado y reanudación; cronómetro con pausa por visibilidad; aleatorización con semilla.
- [x] **Fase 3 · Exportación y herramientas**: `results.html` (archivo local, importar sesiones, CSV/JSON), `collector.html` (alta/edición/importación/validación de tweets, borrador local).
- [x] **Fase 4 · Backend opcional**: `apps-script/Code.gs` (Sheet `sesiones` + `respuestas`, JSON en Drive, idempotencia, lock, sanitización) y guía de despliegue.
- [x] **Fase 5 · Documentación**: README con diccionario de datos, notas metodológicas, privacidad y publicación.
- [x] **Fase 6 · Publicación**: workflow de GitHub Pages, repo creado y publicado, verificación de la URL.
  - Repo: https://github.com/MachineMindCore/perception-evaluator
  - App: https://machinemindcore.github.io/perception-evaluator/
  - Recolector: https://machinemindcore.github.io/perception-evaluator/collector.html
  - Resultados locales: https://machinemindcore.github.io/perception-evaluator/results.html
- [ ] **Pendiente del investigador**: reemplazar los tweets demo por reales con el recolector, configurar `contactEmail`, consentimiento definitivo, endpoint de Apps Script (opcional), volver `tweetsPerSession` a 10 para el estudio final y hacer una prueba piloto.

## Verificación realizada

- Flujo completo en navegador (consentimiento → demografía → práctica → 10 tweets → cierre) con asignación aleatoria de 10 de 24 y respuestas registradas (versión inicial; luego se configuró 1 tweet por sesión para iterar).
- Reanudación tras recargar a mitad de la prueba conservando las respuestas previas.
- Exportación CSV/JSON desde `results.html`: 10 filas, 26 columnas, BOM UTF-8 y nombres con tildes correctos.
- Recolector: carga del banco, alta de tweet, validación de texto obligatorio, detección de ID duplicado y descarga de `tweets.json`.
- Envío a endpoint simulado (POST `text/plain` → JSON `{ok:true}`): estado `ok` en sesión y archivo local; payload con 10 respuestas.
- Sintaxis de `apps-script/Code.gs` validada en motor JS; la ejecución real en Google Apps Script queda sujeta a la cuenta del investigador.
- Sitio publicado verificado por HTTPS (200 en app, recolector, resultados y `data/tweets.json`).
- Iteración posterior verificada: `tweetsPerSession = 1` (práctica + 1 tweet real, etiquetas «1 tweet», botón «Finalizar»), asignación de 1 tweet, y escalas de sentimiento (7 casillas, −3..+3) y acuerdo (5 casillas, −2..+2) con el mismo componente visual, extremos en negrita (`Muy negativo`/`Muy positivo`, `Muy en desacuerdo`/`Muy de acuerdo`) y categoría central en gris (`Neutral`, `Ni de acuerdo ni en desacuerdo`). Se quitó la pregunta de estimación de tiempo; solo queda el tiempo objetivo de lectura.
- Cache-busting: recursos JS/CSS referenciados con `?v=20270101b`; las sesiones en curso con una asignación incompatible con `tweetsPerSession` se descartan al recargar (las completadas quedan en el archivo local).

## Flujo de datos

```
Evaluado → index.html (GitHub Pages)
  ├─ localStorage: sesión en curso / completada (reanudación)
  ├─ results.html: archivo local de sesiones completadas (CSV/JSON)
  ├─ descarga directa: sesion_<uuid>.json / .csv
  └─ (opcional) POST texto/plain → Apps Script /exec
        ├─ Drive: sesion_<uuid>.json
        ├─ Sheet «sesiones»: 1 fila por evaluado
        └─ Sheet «respuestas»: 1 fila por tweet respondido
```

## Archivos

```
index.html, collector.html, results.html
assets/styles.css, assets/favicon.svg
js/config.js, countries.js, store.js, app.js, collector.js, results.js
data/tweets.json
apps-script/Code.gs, README.md
.github/workflows/pages.yml
README.md, PLAN.md, .gitignore
```

## Criterios de aceptación

1. La app completa una sesión de principio a fin en escritorio y móvil, con datos correctos en el JSON/CSV descargado.
2. Los 10 tweets salen aleatoriamente del banco activo, sin repetirse, y la asignación queda registrada.
3. `read_ms` mide solo tiempo visible de lectura y `answer_ms` el tiempo de respuesta.
4. Al recargar a mitad de sesión se retoma sin perder respuestas ya enviadas.
5. `results.html` consolida las sesiones locales y permite exportar CSV/JSON.
6. `collector.html` permite curar el banco y exportar un `tweets.json` que la app acepta.
7. El script de Apps Script crea/actualiza hojas y archivos de Drive sin duplicar sesiones.
8. GitHub Pages queda publicado y accesible por HTTPS.
