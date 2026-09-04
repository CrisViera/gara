import { config } from '../config.js';
import { getAppAuthHeaders, assertAppConfigured } from '../auth/index.js';
import { getTurnContext } from '../orchestrator/turnContext.js';

function appUrl() {
  return String(config.apps.fck?.appUrl || 'https://fckboringstudy.cristianvieracruz.es').replace(
    /\/$/,
    '',
  );
}

async function fckFetch(path, { method = 'GET', body, formData } = {}) {
  assertAppConfigured('fck', { requireToken: true });
  const base = String(config.apps.fck.baseUrl || '').replace(/\/$/, '');
  const headers = getAppAuthHeaders('fck');
  if (formData) {
    delete headers['Content-Type'];
  }
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: formData || (body != null ? JSON.stringify(body) : undefined),
    signal: AbortSignal.timeout(180000),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.error || data.message || `FCK HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], 'base64') };
}

export async function fckListSubjects() {
  const data = await fckFetch('/subjects');
  const subjects = data.subjects || [];
  if (!subjects.length) {
    return {
      mensaje: 'No tienes asignaturas en FCK. Crea una con el nombre de la materia.',
      subjects: [],
    };
  }
  return {
    mensaje: subjects
      .map(
        (s, i) =>
          `${i + 1}. ${s.icon || '📚'} ${s.name} — ${s._count?.documents || 0} materiales, ${s._count?.exams || 0} exámenes`,
      )
      .join('\n'),
    subjects,
  };
}

export async function fckCreateSubject(args) {
  const name = String(args?.name || '').trim();
  if (!name) return { mensaje: 'Dime el nombre de la asignatura.' };
  const data = await fckFetch('/subjects', {
    method: 'POST',
    body: {
      name,
      description: args?.description || null,
      icon: args?.icon || '📚',
    },
  });
  return {
    type: 'open_app',
    app: 'fck',
    label: 'FCK BORING STUDY',
    url: `${appUrl()}/dashboard/subjects/${data.subject.id}`,
    mensaje: `Asignatura creada: ${data.subject?.name}. Ahora sube apuntes y un modelo UNED.`,
    subject: data.subject,
  };
}

async function resolveSubjectId(args) {
  if (args?.subject_id) return String(args.subject_id);
  const name = String(args?.subject_name || args?.name || '').trim().toLowerCase();
  if (!name) return null;
  const data = await fckFetch('/subjects');
  const hit = (data.subjects || []).find(
    (s) =>
      String(s.name).toLowerCase() === name ||
      String(s.name).toLowerCase().includes(name) ||
      name.includes(String(s.name).toLowerCase()),
  );
  return hit?.id || null;
}

export async function fckUploadDocument(args) {
  const subjectId = await resolveSubjectId(args);
  if (!subjectId) {
    return { mensaje: 'Indica la asignatura (nombre o id) donde subir el archivo.' };
  }
  const type = String(args?.doc_type || args?.type || 'NOTES').toUpperCase() === 'EXAM_MODEL'
    ? 'EXAM_MODEL'
    : 'NOTES';

  const ctx = getTurnContext();
  const attachment = args?.attachment || ctx?.attachment;
  const dataUrl = attachment?.dataUrl || args?.data_url;
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) {
    return {
      mensaje:
        'Adjunta el PDF/TXT en el chat (clip) y dime si son apuntes o modelo de examen UNED.',
    };
  }

  const filename = attachment?.name || args?.filename || (type === 'NOTES' ? 'apuntes.pdf' : 'modelo-uned.pdf');
  const form = new FormData();
  form.append('type', type);
  form.append('title', args?.title || filename);
  form.append('file', new Blob([parsed.buffer], { type: parsed.mime || 'application/pdf' }), filename);

  const data = await fckFetch(`/subjects/${subjectId}/documents`, {
    method: 'POST',
    formData: form,
  });

  const chars = data.document?.extractedText?.length || 0;
  return {
    type: 'open_app',
    app: 'fck',
    label: 'FCK BORING STUDY',
    url: `${appUrl()}/dashboard/subjects/${subjectId}`,
    mensaje: chars
      ? `Subido como ${type === 'NOTES' ? 'apuntes' : 'modelo UNED'} (${chars} caracteres leídos).`
      : `Subido como ${type === 'NOTES' ? 'apuntes' : 'modelo UNED'}, pero no pude extraer texto legible.`,
    document: data.document,
  };
}

export async function fckGenerateExam(args) {
  const subjectId = await resolveSubjectId(args);
  if (!subjectId) return { mensaje: '¿De qué asignatura genero el examen?' };
  const data = await fckFetch(`/subjects/${subjectId}/generate`, {
    method: 'POST',
    body: { questionCount: Number(args?.question_count) || 15 },
  });
  const exam = data.exam;
  return {
    type: 'open_app',
    app: 'fck',
    label: 'FCK BORING STUDY',
    url: `${appUrl()}/dashboard/subjects/${subjectId}/exams/${exam.id}`,
    mensaje: `Examen listo: «${exam.title}» (${exam.questionCount || exam.questions?.length || 15} preguntas). Puedes hacerlo en la app o pedirme que te pase las preguntas aquí.`,
    exam: { id: exam.id, title: exam.title, subjectId, questionCount: exam.questionCount },
  };
}

export async function fckFromFailures(args) {
  const subjectId = await resolveSubjectId(args);
  if (!subjectId) return { mensaje: '¿De qué asignatura repaso los fallos?' };
  const data = await fckFetch('/exams/from-failures', {
    method: 'POST',
    body: {
      subjectId,
      questionCount: Number(args?.question_count) || 15,
    },
  });
  const exam = data.exam;
  return {
    type: 'open_app',
    app: 'fck',
    label: 'FCK BORING STUDY',
    url: `${appUrl()}/dashboard/subjects/${subjectId}/exams/${exam.id}`,
    mensaje: `Repaso de fallos listo (${data.failedCount || '?'} fallos previos): «${exam.title}».`,
    exam: { id: exam.id, title: exam.title, subjectId },
  };
}

export async function fckListExams(args) {
  const subjectId = await resolveSubjectId(args);
  if (!subjectId) return { mensaje: '¿De qué asignatura listo los exámenes?' };
  const data = await fckFetch(`/subjects/${subjectId}`);
  const exams = data.subject?.exams || [];
  if (!exams.length) {
    return { mensaje: 'No hay exámenes aún. Genera uno con tus apuntes y el modelo UNED.', exams: [] };
  }
  return {
    mensaje: exams
      .map((e, i) => {
        const last = e.attempts?.[0];
        const score =
          last?.finishedAt && last.score != null ? ` · última nota ${last.score}${last.passed ? ' ✓' : ' ✗'}` : '';
        return `${i + 1}. ${e.title} (${e._count?.questions || e.questionCount} preg.)${score} [id:${e.id}]`;
      })
      .join('\n'),
    exams,
    subjectId,
  };
}

export async function fckGetExam(args) {
  const examId = String(args?.exam_id || '').trim();
  if (!examId) return { mensaje: 'Necesito el id del examen (o genéralo / lista antes).' };
  const data = await fckFetch(`/exams/${examId}`);
  const exam = data.exam;
  const questions = (exam.questions || []).map((q) => ({
    id: q.id,
    order: q.order,
    prompt: q.prompt,
    options: q.options,
    topic: q.topic,
  }));
  const lines = questions.map((q) => {
    const opts = (q.options || []).map((o) => `   ${o.key}) ${o.text}`).join('\n');
    return `${q.order}. ${q.prompt}\n${opts}`;
  });
  return {
    type: 'open_app',
    app: 'fck',
    label: 'FCK BORING STUDY',
    url: exam.subject?.id
      ? `${appUrl()}/dashboard/subjects/${exam.subject.id}/exams/${exam.id}`
      : `${appUrl()}/dashboard`,
    mensaje: `Examen «${exam.title}» — responde aquí con las letras (ej. 1:a 2:c …) o ábrelo en la app.\n\n${lines.join('\n\n')}`,
    exam: {
      id: exam.id,
      title: exam.title,
      subjectId: exam.subject?.id,
      passScore: exam.passScore,
      questionCount: questions.length,
    },
    questions,
  };
}

export async function fckSubmitExam(args) {
  const examId = String(args?.exam_id || '').trim();
  if (!examId) return { mensaje: 'Falta exam_id para entregar.' };

  let answers = args?.answers;
  if (typeof answers === 'string') {
    // "1:a 2:c 3:b" or "a,c,b,d"
    const map = {};
    const examData = await fckFetch(`/exams/${examId}`);
    const questions = examData.exam?.questions || [];
    const compact = answers.split(/[\s,;]+/).filter(Boolean);
    if (compact.every((x) => /^[a-d]$/i.test(x)) && compact.length === questions.length) {
      questions.forEach((q, i) => {
        map[q.id] = compact[i].toLowerCase();
      });
    } else {
      for (const part of answers.split(/[\s,;]+/)) {
        const m = part.match(/^(\d+)\s*[:\-.=]?\s*([a-d])$/i);
        if (m) {
          const q = questions.find((x) => Number(x.order) === Number(m[1]));
          if (q) map[q.id] = m[2].toLowerCase();
        }
      }
    }
    answers = map;
  }

  if (!answers || typeof answers !== 'object') {
    return {
      mensaje:
        'Pásame las respuestas (ej. «1:a 2:c 3:b…» o un objeto { questionId: "a" }) o abre el examen en la app.',
    };
  }

  const data = await fckFetch(`/exams/${examId}/submit`, {
    method: 'POST',
    body: { answers },
  });

  const s = data.summary || {};
  const topics = Object.entries(s.topicFails || {})
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `· ${t}: ${n}`)
    .join('\n');

  const reviewLines = (data.attempt?.answers || [])
    .slice(0, 15)
    .map((a, i) => {
      const mark = a.isCorrect === true ? '✓' : a.isCorrect === false ? '✗' : '—';
      return `${i + 1}. ${mark} tu: ${a.selected || 'blanco'} · correcta: ${a.question?.correctOption}`;
    })
    .join('\n');

  const examMeta = await fckFetch(`/exams/${examId}`).catch(() => null);
  const subjectId = examMeta?.exam?.subject?.id;

  return {
    mensaje: [
      s.passed ? `¡Aprobado! Nota ${s.score}` : `Nota ${s.score} (necesitas ${s.passScore})`,
      `${s.correct} bien · ${s.incorrect} mal · ${s.blank} en blanco`,
      topics ? `Fallos por tema:\n${topics}` : '',
      reviewLines ? `Corrección:\n${reviewLines}` : '',
      'Si quieres, genero un examen solo con tus fallos.',
    ]
      .filter(Boolean)
      .join('\n'),
    summary: s,
    ...(subjectId
      ? {
          type: 'open_app',
          app: 'fck',
          label: 'FCK BORING STUDY',
          url: `${appUrl()}/dashboard/subjects/${subjectId}/exams/${examId}`,
        }
      : {}),
  };
}

export async function fckLastResult(args) {
  const subjectId = await resolveSubjectId(args);
  if (!subjectId) return { mensaje: '¿De qué asignatura quieres la última corrección?' };
  const data = await fckFetch(`/subjects/${subjectId}`);
  const history = data.history || [];
  if (!history.length) return { mensaje: 'Aún no hay intentos corregidos en esa asignatura.' };
  const last = history[0];
  return {
    type: 'open_app',
    app: 'fck',
    label: 'FCK BORING STUDY',
    url: `${appUrl()}/dashboard/subjects/${subjectId}/exams/${last.examId}`,
    mensaje: `Último intento: «${last.examTitle}» → ${last.score}${last.passed ? ' (aprobado)' : ' (suspenso)'}.`,
    last,
  };
}
