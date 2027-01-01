// Configuración del estudio. Editá este archivo antes de publicar.
export const CONFIG = {
  study: {
    title: 'Percepción de tweets',
    subtitle: 'Estudio sobre percepción temporal, sentimental y racional de lectores',
    description:
      'Vas a participar en un estudio de investigación sobre cómo las personas leen y perciben publicaciones en redes sociales. ' +
      'Primero te pediremos algunos datos demográficos y después leerás una serie de tweets y responderás preguntas breves sobre cada uno.',
    contactEmail: 'investigador@ejemplo.org',
    estimatedMinutes: 6,
  },

  // Banco de tweets (relativo a la raíz del sitio)
  tweetsUrl: './data/tweets.json',

  // Cantidad de tweets por sesión (se eligen al azar sin repetición).
  // 1 por ahora para iterar rápido; poner 10 (o el valor del estudio) antes de aplicar.
  tweetsPerSession: 1,

  // Ejercicio de práctica antes de los tweets reales (no se guarda)
  practice: {
    enabled: true,
    tweet: {
      id: 'practica',
      author_name: 'Cuenta de práctica',
      author_handle: 'practica',
      created_at: '',
      text:
        'Este es un tweet de práctica. Leelo a tu ritmo y, cuando termines, presioná «Ya lo leí». ' +
        'Después vas a responder unas preguntas sobre él.',
    },
  },

  demographics: {
    minAge: 18,
    maxAge: 99,
  },

  scales: {
    // Sentimiento percibido: escala de -3 (muy negativo) a +3 (muy positivo)
    sentiment: { min: -3, max: 3 },
    // Acuerdo con la afirmación: 1 (muy en desacuerdo) a 5 (muy de acuerdo)
    agreement: { min: 1, max: 5 },
    // Estimación subjetiva del tiempo de lectura (opcional)
    perceivedDuration: { enabled: true, required: false },
  },

  storage: {
    // URL del Web App de Google Apps Script terminada en /exec.
    // Si queda vacía, la app funciona en modo descarga: el evaluado descarga su JSON/CSV.
    endpointUrl: '',
    // Opcional: debe coincidir con SHARED_SECRET en Code.gs si lo definís.
    secret: '',
  },

  // Máximo de sesiones completadas que se guardan en el navegador (modo laboratorio)
  archiveLimit: 1000,
};
