import { getAiClient, verifyAuthorizedAiCaller } from './_auth.js';

interface AssistantTaskContext {
  id: string;
  title: string;
  quadrant: string;
  status: string;
  dueDate: string;
  estimatedPomodoros: number;
  completedPomodoros: number;
  assigneeName: string;
}

interface AssistantHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

const WORKFLOW_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Respuesta clara, práctica y concisa en español para organizar el flujo de trabajo del usuario.',
    },
    suggestedTasks: {
      type: 'array',
      description: 'Lista opcional de nuevas tareas sugeridas listas para crear en Pomotask.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          quadrant: { type: 'string', enum: ['do', 'schedule', 'delegate', 'eliminate'] },
          estimatedPomodoros: { type: 'integer' },
          dueDate: { type: 'string', description: 'Fecha en formato YYYY-MM-DD o cadena vacía' },
        },
        required: ['title', 'description', 'quadrant', 'estimatedPomodoros', 'dueDate'],
      },
    },
    reclassifications: {
      type: 'array',
      description: 'Recomendaciones opcionales para mover tareas existentes a otro cuadrante de Eisenhower.',
      items: {
        type: 'object',
        properties: {
          taskId: { type: 'string' },
          taskTitle: { type: 'string' },
          recommendedQuadrant: { type: 'string', enum: ['do', 'schedule', 'delegate', 'eliminate'] },
          reason: { type: 'string' },
        },
        required: ['taskId', 'taskTitle', 'recommendedQuadrant', 'reason'],
      },
    },
  },
  required: ['reply', 'suggestedTasks', 'reclassifications'],
};

export async function POST(request: Request): Promise<Response> {
  try {
    const authResult = await verifyAuthorizedAiCaller(request.headers.get('authorization'));
    if (!authResult.ok) {
      return Response.json({ error: authResult.error }, { status: authResult.status });
    }

    if (!process.env.GEMINI_API_KEY) {
      return Response.json(
        {
          error:
            'No se encontró GEMINI_API_KEY en el servidor. Configurala en Vercel > Settings > Environment Variables.',
        },
        { status: 500 }
      );
    }

    let body: {
      prompt?: string;
      workspaceName?: string;
      tasks?: AssistantTaskContext[];
      weeklyPomodoros?: number;
      history?: AssistantHistoryItem[];
      todayDate?: string;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return Response.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
    }

    const {
      prompt,
      workspaceName = 'Espacio Personal',
      tasks = [],
      weeklyPomodoros = 0,
      history = [],
      todayDate = new Date().toISOString().slice(0, 10),
    } = body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      return Response.json({ error: 'El mensaje para el asistente no puede estar vacío.' }, { status: 400 });
    }

    const safeTasks = Array.isArray(tasks) ? tasks.slice(0, 40) : [];
    const safeHistory = Array.isArray(history) ? history.slice(-6) : [];

    const taskSummary =
      safeTasks.length === 0
        ? 'Actualmente no hay tareas cargadas en este espacio.'
        : safeTasks
            .map(
              (t) =>
                `- [ID:${t.id}] "${t.title}" | Cuadrante: ${t.quadrant} | Estado: ${t.status} | Vence: ${t.dueDate || 'sin fecha'} | Pomodoros: ${t.completedPomodoros}/${t.estimatedPomodoros} | Responsable: ${t.assigneeName}`
            )
            .join('\n');

    const historyText =
      safeHistory.length > 0
        ? '\nHistorial reciente de la conversación:\n' +
          safeHistory.map((h) => `${h.role === 'user' ? 'Usuario' : 'Asistente'}: ${h.content}`).join('\n')
        : '';

    const systemInstruction = `Sos el asistente virtual de productividad integrado en Pomotask.
Respondé siempre en español rioplatense/neutro claro, profesional y directo.
Tu especialidad es ayudar a organizar el flujo de trabajo combinando:
1. Matriz de Eisenhower:
   - "do": Urgente e Importante (Hacer ahora)
   - "schedule": No Urgente e Importante (Planificar)
   - "delegate": Urgente y No Importante (Delegar)
   - "eliminate": No Urgente y No Importante (Posponer / Eliminar)
2. Técnica Pomodoro (bloques de enfoque de 25 minutos con descansos).
3. Gestión ágil de equipos y priorización realista.

Reglas estrictas:
- Basate en las tareas reales provistas en el contexto; nunca inventes IDs en reclassifications (usá solo taskId exactos del contexto).
- Si el usuario pide descomponer un objetivo, crear un plan o proponer tareas, devolvé ítems concretos en suggestedTasks con estimatedPomodoros entre 1 y 8 y dueDate en formato YYYY-MM-DD (o "" si no aplica).
- Si no corresponde sugerir tareas nuevas o reclasificaciones, devolvé arrays vacíos [].
- Mantené "reply" bien estructurado, útil y conciso (máximo 180 palabras).`;

    const fullPrompt = `Fecha actual: ${todayDate}
Espacio activo: ${workspaceName}
Pomodoros completados esta semana: ${weeklyPomodoros}

Tareas actuales en el espacio:
${taskSummary}
${historyText}

Solicitud del usuario:
${prompt.trim()}`;

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: fullPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: WORKFLOW_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return Response.json({ error: 'El asistente no devolvió una respuesta legible.' }, { status: 502 });
    }

    const parsed = JSON.parse(rawText);
    return Response.json({
      reply: typeof parsed.reply === 'string' ? parsed.reply : 'Listo, revisá las sugerencias.',
      suggestedTasks: Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks : [],
      reclassifications: Array.isArray(parsed.reclassifications) ? parsed.reclassifications : [],
    });
  } catch (error: unknown) {
    console.error('Error en /api/ai/workflow:', error);
    const message = error instanceof Error ? error.message : 'Error interno consultando a Gemini.';
    return Response.json({ error: message }, { status: 500 });
  }
}
