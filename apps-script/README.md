# Receptor en Google Apps Script

Guarda cada sesión enviada por la app en dos lugares dentro de tu cuenta de Google:

- **Google Drive**: archivo `sesion_<session_id>.json` en una carpeta (por defecto `perception-evaluator-data`).
- **Google Sheets**: una fila por sesión en la hoja `sesiones` y una fila por tweet respondido en la hoja `respuestas`.

Es gratis, no requiere tarjeta y no expone ningún token en el navegador.

## Puesta en marcha (5–10 minutos)

1. Creá una hoja de cálculo nueva en Google Sheets (por ejemplo «Perception Evaluator Data»).
2. En esa hoja: **Extensiones → Apps Script**.
3. Borrá el contenido de `Código.gs` y pegá el contenido completo de [`Code.gs`](./Code.gs).
4. (Opcional) Ajustá la constante `CONFIG` al inicio del script:
   - `FOLDER_ID`: ID de una carpeta de Drive existente (si lo dejás vacío se crea y usa `perception-evaluator-data`).
   - `SHARED_SECRET`: si definís un valor, poné el mismo en `storage.secret` de `js/config.js`. Es solo un filtro básico anti-spam: cualquiera que inspeccione la app publicada puede verlo.
5. **Guardar** (💾) y luego **Implementar → Nueva implementación**:
   - Tipo: **Aplicación web**.
   - Descripción: `Perception Evaluator`.
   - Ejecutar como: **Yo**.
   - Quién puede acceder: **Cualquier persona**.
   - Implementar → autorizar permisos (Drive, Sheets) → en la advertencia: *Configuración avanzada → Ir al proyecto (no seguro) → Permitir*.
6. Copiá la **URL de la aplicación web** (termina en `/exec`).
7. En `js/config.js`:
   ```js
   storage: {
     endpointUrl: 'https://script.google.com/macros/s/AKfy.../exec',
     secret: '', // o el mismo SHARED_SECRET si lo definiste
   }
   ```
   Hacé commit y push para que GitHub Pages publique el cambio.
8. **Probar**: abrí la URL `/exec` en el navegador; debe responder `{"ok":true,"service":"perception-evaluator",...}`. Después completá una sesión de prueba en la app y verificá:
   - la carpeta `perception-evaluator-data` en tu Drive con el `sesion_<uuid>.json`;
   - las hojas `sesiones` y `respuestas` con la fila nueva.

## Notas

- Usá siempre la URL `/exec` (no `/dev`), y mantené el acceso en «Cualquier persona» o la app recibirá un redirect al login y fallará el envío.
- Si la app no puede confirmar el envío (error de red, CORS, timeout), muestra un aviso y ofrece **reintentar** y **descargar** la sesión. Los reintentos son idempotentes: el script ignora un `session_id` ya registrado.
- Si cambiás `Code.gs`, creá una **nueva versión** de la implementación: Implementar → Administrar implementaciones → editar (✏️) → Versión: Nueva versión → Implementar. La URL `/exec` no cambia.
- El JSON crudo en Drive y las filas en Sheets son la misma información; usá la hoja para analizar (CSV directo) y Drive como respaldo íntegro.
- Los encabezados de las hojas se crean solos. No los renombres ni reordenes columnas si esperás seguir recibiendo datos con el script actual.
- Cualquier persona con la URL del Web App puede enviar datos (igual que con cualquier formulario público). El `SHARED_SECRET` y la validación del script reducen el ruido, pero no reemplazan un control de acceso real.
- Los datos (incluido el nombre del evaluado) quedan en tu cuenta de Google; revisá la política de privacidad de tu institución y el consentimiento informado.
