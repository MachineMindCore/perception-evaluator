# Percepción de tweets · Evaluador de sesión

Webapp estática (HTML/CSS/JS, sin backend propio) para un estudio sobre **percepción temporal, sentimental y racional** de lectores expuestos a tweets. Corre en **GitHub Pages** y registra una sesión independiente por evaluado.

- App de evaluación: `index.html` → https://machinemindcore.github.io/perception-evaluator/
- Recolector de tweets: `collector.html` → https://machinemindcore.github.io/perception-evaluator/collector.html
- Resultados locales (modo laboratorio): `results.html` → https://machinemindcore.github.io/perception-evaluator/results.html
- Plan y decisiones: [`PLAN.md`](./PLAN.md)

> **Importante:** el banco `data/tweets.json` incluido tiene 24 tweets **de ejemplo (demo)** escritos para que la app funcione de punta a punta. Reemplazalos por tweets reales con el recolector antes de aplicar el estudio.

## Qué hace

1. **Consentimiento** informado (checkbox obligatorio).
2. **Datos demográficos** suministrados por el evaluado: nombre, país y edad.
3. **Práctica** opcional (1 tweet de práctica; no se guarda).
4. **Prueba**: `tweetsPerSession` tweets elegidos al azar sin repetición de un banco mayor, en orden aleatorio con semilla reproducible. Ahora está en **1 tweet** para iterar rápido; para el estudio final cambiarlo a 10 (o al valor que corresponda).
   - **Lectura**: se muestra el tweet y se mide el tiempo hasta «Ya lo leí» (`read_ms`, con pausa si la pestaña queda oculta).
   - **Valoración**: sentimiento percibido (escala −3 a +3) y acuerdo con la afirmación (escala −2 a +2, con 0 = ni de acuerdo ni en desacuerdo). Ambas usan la misma fila de casillas; las categorías extremas van en negrita y la categoría central en gris.
5. **Cierre**: la sesión queda en `localStorage` (recuperable si se recarga), en el archivo local del navegador (`results.html`) y, si configurás el endpoint, se envía a **Google Apps Script** (hoja de cálculo + JSON en Drive). Siempre se puede descargar en JSON y CSV.

No hay login ni cuentas: cada sesión es un registro temporal con su `session_id` (UUID) y se conserva aunque el evaluado cierre el navegador (en ese mismo equipo).

## Probar en local

No requiere build ni dependencias. Desde la raíz del repo:

```bash
python -m http.server 8000
```

Abrí <http://localhost:8000>. (Abrir `index.html` con `file://` no funciona porque los módulos ES y `fetch` necesitan HTTP.)

## Configuración

Todo se ajusta en [`js/config.js`](./js/config.js):

| Clave | Para qué |
|---|---|
| `study.title`, `subtitle`, `description`, `contactEmail`, `estimatedMinutes` | Textos de portada, consentimiento y correo de contacto |
| `tweetsUrl` | Ruta del banco (`./data/tweets.json`) |
| `tweetsPerSession` | Cantidad de tweets por sesión (ahora **1** para iterar; 10 para el estudio final) |
| `practice` | Activar/desactivar práctica y texto de la misma |
| `demographics.minAge`, `maxAge` | Rango de edad admitido |
| `scales.sentiment`, `scales.agreement` | Extremos de las escalas (−3..+3 y −2..+2) |
| `storage.endpointUrl` | URL `/exec` del Web App de Apps Script. Vacío = modo descarga |
| `storage.secret` | Secreto opcional compartido con Apps Script |
| `archiveLimit` | Máximo de sesiones guardadas en el navegador |

### Opciones de almacenamiento

| Modo | Cómo | Cuándo conviene |
|---|---|---|
| **Descarga** (por defecto) | El evaluado descarga su JSON/CSV al terminar y lo envía al investigador. Las sesiones también quedan en `results.html` de ese navegador. | Sesiones presenciales en un equipo del laboratorio, o remoto con envío manual |
| **Google Apps Script** | Cada sesión se envía sola: JSON a una carpeta de Drive + filas en una hoja de cálculo. Ver [`apps-script/README.md`](./apps-script/README.md). | Sesiones remotas donde no querés depender de que el evaluado envíe un archivo |

Sin endpoint configurado la app funciona completa igual; solo cambia el paso final.

## Recolectar tweets (`collector.html`)

La API gratuita de X no permite leer búsquedas de forma práctica y el acceso académico dejó de ser gratuito, así que el banco se cura una vez y se congela en el repo (reproducible y sin dependencias en tiempo de ejecución).

1. Entrá a `/collector.html` (o abrilo en local).
2. Pegá la URL del tweet (`https://x.com/usuario/status/ID`): se completan ID y handle. «Autocompletar desde URL (oEmbed)» intenta traer autor y texto desde el endpoint público de X; X suele bloquear esa consulta desde el navegador, en cuyo caso pegá el texto y el autor a mano. Para cada tweet agregá etiquetas (tema, idioma) y, si querés, un sentimiento de referencia.
3. Marcá **Inactivo** para excluir un tweet sin borrarlo. Los tweets marcados **Demo** sirven de ejemplo y no deberían quedar activos en un estudio real.
4. **Descargar tweets.json** y reemplazar `data/tweets.json` en el repo (`git commit` + `git push`). El borrador queda en `localStorage` hasta que publiques.

El banco admite importar/exportar JSON, editar y eliminar. Reglas: al menos tantos tweets activos como `tweetsPerSession` (hoy 1), IDs únicos y texto obligatorio. Si el banco tiene exactamente esa cantidad de activos, la aleatoriedad es la del orden (o del único tweet si es 1); con 30–60 activos y 10 por sesión, cada evaluado ve un subconjunto distinto.

## Datos que se guardan

### Sesión (`session_id`, `status`, `device`, `consent`, `participant`, `assignment`, `practice`, `responses`, `timing`, `upload`)

| Campo | Descripción |
|---|---|
| `session_id` | UUID de la sesión |
| `created_at`, `started_at`, `completed_at` | Marcas de tiempo ISO 8601 (hora local convertida a UTC) |
| `consent.accepted`, `accepted_at` | Consentimiento |
| `participant.name`, `country`, `age` | Datos suministrados por el evaluado (la edad es entera) |
| `device.*` | User-agent, idioma, zona horaria, offset y viewport |
| `assignment.seed`, `pool_size`, `tweet_ids` | Semilla y tweets asignados, para reproducir la selección |
| `practice.read_ms`, `hidden_ms`, `answer_ms` | Práctica (informativo, no forma parte de `responses`) |
| `timing.test_started_at`, `test_finished_at`, `test_ms`, `total_ms` | Duraciones de la prueba y de la sesión completa |
| `upload.state` | `skipped` (modo descarga), `pending`, `ok` o `error` |

Cada elemento de `responses`:

| Campo | Descripción |
|---|---|
| `tweet_id`, `position` | Tweet mostrado y posición (1..N; con la configuración actual de 1 tweet, siempre 1) |
| `shown_at`, `read_done_at`, `answer_done_at` | Marcas de tiempo ISO |
| `read_ms` | **Tiempo de lectura**: ms con la pestaña visible entre que el tweet se pinta y se pulsa «Ya lo leí» |
| `hidden_ms` | ms con la pestaña oculta durante la lectura (se excluyen de `read_ms`) |
| `answer_ms` | ms entre que aparecen las preguntas y se envía la valoración |
| `sentiment` | Entero de −3 (muy negativo) a +3 (muy positivo); fila de 7 casillas, extremos en negrita y «Neutral» en gris |
| `agreement` | Entero de −2 (muy en desacuerdo) a +2 (muy de acuerdo), con 0 = «Ni de acuerdo ni en desacuerdo»; fila de 5 casillas, extremos en negrita y centro en gris |

### Exportación CSV

`results.html`, el botón «Descargar CSV» y el script de Apps Script producen una fila por respuesta (formato tidy) con: `session_id`, `started_at`, `completed_at`, `name`, `country`, `age`, `device_language`, `timezone`, `viewport`, `assignment_seed`, `pool_size`, `position`, `tweet_id`, `shown_at`, `read_ms`, `hidden_ms`, `read_done_at`, `answer_ms`, `answer_done_at`, `sentiment`, `agreement`, `total_ms`, `test_ms`, `upload_status`, `upload_error`. El CSV lleva BOM UTF-8 para Excel.

Para unir respuestas con características de los tweets (etiquetas, sentimiento de referencia), cruzá por `tweet_id` con `data/tweets.json`.

## Resultados locales (`results.html`)

- Lista las sesiones completadas en **este navegador** (`localStorage`), con descarga individual o combinada de JSON/CSV.
- «Importar sesiones JSON…» permite combinar archivos de sesión de otros equipos y exportarlos juntos como CSV/JSON; las importadas viven solo en memoria hasta descargar.
- No hay sincronización entre dispositivos: para recolección remota usá el endpoint de Apps Script.

## Publicación en GitHub Pages

El repo incluye `.github/workflows/pages.yml`: cada push a `main` publica la raíz del repo con Actions (Pages → Source: GitHub Actions). No subas datos de sesiones al repo (`.gitignore` bloquea `sesion_*.json`, `data/sessions/` y `data/raw/`).

**Caché del navegador**: GitHub Pages cachea los archivos unos minutos. Para que los cambios de JS/CSS se vean de inmediato, los HTML e imports llevan un parámetro de versión (`?v=20270101b`). Cuando edites JS o CSS, subí ese valor en `index.html`, `collector.html`, `results.html` y en los imports de `js/app.js`, `js/collector.js` y `js/results.js` (o pedile a quien mantenga el repo que lo haga). Alternativa rápida para el evaluado: recarga forzada (Ctrl+F5).

## Notas metodológicas

- **Validez del tiempo de lectura**: el cronómetro arranca tras el primer pintado y se pausa si la pestaña no está visible. Descartá o marcá lecturas anormalmente cortas (p. ej. < 300–500 ms) durante la limpieza. La práctica reduce el efecto de novedad.
- **Diseño**: si usás un banco mayor a 10, cada evaluado ve una asignación aleatoria; para el paper conviene un modelo multinivel con interceptos aleatorios por participante y por tweet. Si preferís estímulos idénticos, dejá exactamente 10 activos (solo se aleatoriza el orden).
- **Sentimiento**: `sentiment` es lo que percibe el lector; `baseline_sentiment` en el banco es una etiqueta de referencia que podés asignar offline (manual o modelo) para contrastar.
- **Sesgo de orden**: el orden ya se aleatoriza; guardá `assignment_seed` y `tweet_ids` para auditoría.
- **Privacidad y ética**: el nombre es dato personal; ajustá el texto de consentimiento a tu comité de ética. Si necesitás anonimizar, pedí un código en lugar del nombre (cambiando la etiqueta del campo) y guardá la correspondencia aparte. Los sitios de Pages son públicos; el repo también si estás en plan gratuito.
- **X/Twitter**: almacenar texto de tweets para investigación y publicar solo IDs es la práctica habitual; revisá los términos vigentes de X y las normas de tu institución antes de publicar el banco o extracts.

## Estructura

```
index.html, collector.html, results.html
assets/styles.css, assets/favicon.svg
js/config.js, countries.js, store.js, app.js, collector.js, results.js
data/tweets.json                  ← banco de estímulos (demo por defecto)
apps-script/Code.gs, README.md    ← receptor opcional Google Apps Script
.github/workflows/pages.yml       ← deploy a GitHub Pages
PLAN.md                           ← plan de ejecución y decisiones
```
