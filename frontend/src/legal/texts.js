export const COOKIE_KEY = 'gara.consent.v1'

export const privacyText = {
  title: 'Política de privacidad',
  updated: '21 de agosto de 2026',
  sections: [
    {
      heading: 'Quién trata tus datos',
      body: 'Gara es un asistente personal autoalojado. El responsable del tratamiento es quien opera esta instancia (tú, o la persona que te da acceso). Los datos se guardan en el servidor de Gara y, en el navegador, en almacenamiento local.',
    },
    {
      heading: 'Qué datos usamos',
      body: 'Cuenta (nombre, email y contraseña cifrada). Vínculos con Mindra, iGym, QueFalta, MusaMetrica, Questly, Easyout y Carmen (tokens cifrados; Carmen se empareja con un código del PC, no con email). Conversaciones. Memoria de hábitos. Avisos y recordatorios. Ubicación aproximada solo si la concedes. Audio de voz solo para transcribir el turno. Si compartes un enlace o foto con Gara, se usa para ese turno.',
    },
    {
      heading: 'Para qué',
      body: 'Identificarte, hablarte por tu nombre, ejecutar lo que pides en tus apps, recordar costumbres y, con permiso, situarte (tiempo o sitios cerca). Base jurídica: ejecución del servicio que solicitas (art. 6.1.b RGPD) y consentimiento para ubicación y cookies no estrictamente necesarias (art. 6.1.a).',
    },
    {
      heading: 'Conservación y encargados',
      body: 'Se conservan mientras tengas cuenta. La transcripción y las respuestas pueden pasar por el proveedor de modelo (OpenAI o Groq) y, si usas ubicación, por servicios de geocodificación y meteorología. No vendemos datos ni hacemos publicidad.',
    },
    {
      heading: 'Tus derechos (LOPD / RGPD)',
      body: 'Puedes acceder, rectificar y borrar tus datos. En Cuenta puedes vaciar la memoria, vaciar los chats, descargar un JSON con tus datos (portabilidad) o borrar la cuenta. También puedes revocar la ubicación, los avisos y las cookies no esenciales. Para ejercer derechos ARCO+, usa Cuenta o contacta a quien opera esta instancia. Puedes reclamar ante la AEPD (aepd.es).',
    },
  ],
}

export const cookiesText = {
  title: 'Política de cookies',
  updated: '21 de agosto de 2026',
  sections: [
    {
      heading: 'Qué guardamos en el dispositivo',
      body: 'Gara no usa cookies de publicidad ni de redes sociales. Sí usa almacenamiento local del navegador, que la normativa de cookies trata de forma equivalente cuando identifica o recuerda preferencias.',
    },
    {
      heading: 'Necesarias',
      body: 'Sesión de cuenta, chats cifrados en origen y el propio consentimiento. Sin ellas la app no puede funcionar. No requieren opt-in más allá de usar el servicio.',
    },
    {
      heading: 'Preferencias y ubicación',
      body: 'Tema claro/oscuro, si Gara lee en voz alta, onboarding y, si lo permites, la última zona aproximada. Puedes aceptarlos, dejar solo lo esencial o cambiarlo después en Cuenta.',
    },
    {
      heading: 'Cómo cambiarlo',
      body: 'En Cuenta puedes vaciar la memoria, vaciar los chats, apagar la ubicación y volver a ver este aviso. Borrar los datos del sitio en el navegador elimina el almacenamiento local.',
    },
  ],
}
