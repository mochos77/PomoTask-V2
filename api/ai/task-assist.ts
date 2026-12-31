import { getAiClient, verifyAuthorizedAiCaller } from './_auth.js';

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
      action?: 'generate_description' | 'summarize_comments';
      title?: string;
      taskTitle?: string;
      description?: string;
      taskDescription?: string;
      context?: string;
      quadrant?: string;
      comments?: Array<{ authorName?: string; author?: string; text: string }>;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return Response.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
    }

    const action = body.action;
    const title = (body.title || body.taskTitle || '').trim();
    const description = (body.description || body.taskDescription || '').trim();
    const context = (body.context || '').trim();
    const quadrant = (body.quadrant || 'do').trim();
    const comments = Array.isArray(body.comments) ? body.comments : [];

    const ai = getAiClient();

    if (action === 'generate_description') {
      if (!title) {
        return Response.json({ error: 'Necesitamos un título para generar la descripción.' }, { status: 400 });
      }
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Generá una descripción clara y accionable en español para esta tarea de PomoTask:
Título: ${title}
Contexto GTD: ${context || 'general'}
Cuadrante Eisenhower: ${quadrant}
Notas previas: ${description || 'ninguna'}

Incluí:
1) Objetivo concreto (1-2 líneas)
2) Próxima acción física (metodología GTD)
3) 3 criterios de entrega claros en formato de lista simple.
Máximo 130 palabras, sin markdown excesivo.`,
        system_instruction: 'Sos PomoTask AI, experto en metodología GTD y redacción de tareas ejecutables.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      return Response.json({ result: interaction.output_text?.trim() || '' });
    }

    if (action === 'summarize_comments') {
      const safeComments = comments.slice(-30);
      if (safeComments.length === 0) {
        return Response.json({ error: 'No hay comentarios en esta tarea para resumir.' }, { status: 400 });
      }
      const threadText = safeComments
        .map((c) => `${c.authorName || c.author || 'Usuario'}: ${c.text}`)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Resumí el siguiente hilo de comentarios de la tarea "${title}":\n\n${threadText}\n\nEntregá un resumen ejecutivo en español con:\n- Puntos clave acordados\n- Bloqueos o preguntas abiertas (si existen)\n- Próximo paso recomendado\nMáximo 140 palabras.`,
        system_instruction: 'Sos PomoTask AI, sintetizás conversaciones de equipo con precisión y claridad.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      return Response.json({ result: interaction.output_text?.trim() || '' });
    }

    return Response.json({ error: 'Acción de IA no soportada.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Error en /api/ai/task-assist:', error);
    const message = error instanceof Error ? error.message : 'Error interno consultando a Gemini.';
    return Response.json({ error: message }, { status: 500 });
  }
}
