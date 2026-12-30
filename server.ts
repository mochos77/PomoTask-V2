import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const AI_ALLOWED_EMAILS = new Set([
  'admin@example.invalid',
  'assistant@example.invalid',
]);

// Bind token verification to the project compiled into this exact frontend.
const targetFile = isProduction ? 'dist/target.json' : 'firebase-applet-config.json';
const target = JSON.parse(fs.readFileSync(path.resolve(__dirname, targetFile), 'utf8'));
const FIREBASE_PROJECT_ID: string = target.projectId;
if (!FIREBASE_PROJECT_ID || (isProduction && (
  FIREBASE_PROJECT_ID !== (process.env.POMO_PROJECT_ID || 'demo-pomo') ||
  target.database !== (process.env.POMO_DATABASE_ID || '(default)')
))) {
  throw new Error('El proyecto o la base no coincide con la compilación. Revisá DEPLOY.md');
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('No se pudieron obtener los certificados de verificación de Firebase.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const json = Buffer.from(normalized + pad, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

async function verifyAuthorizedAiCaller(
  authHeader: string | undefined
): Promise<{ ok: true; email: string; uid: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Se requiere sesión autenticada para usar el Asistente IA.' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Token de sesión inválido.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    return { ok: false, status: 401, error: 'Token de sesión malformado.' };
  }

  if (header.alg !== 'RS256' || !header.kid) {
    return { ok: false, status: 401, error: 'Algoritmo de token no admitido.' };
  }

  let certs = await getFirebasePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    // Force refresh once in case Google rotated keys
    certsExpiresAt = 0;
    certs = await getFirebasePublicCerts();
    cert = certs[header.kid];
  }
  if (!cert) {
    return { ok: false, status: 401, error: 'Certificado de firma de sesión inválido.' };
  }

  const normalizedSig = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = normalizedSig.length % 4 === 0 ? '' : '='.repeat(4 - (normalizedSig.length % 4));
  const signature = Buffer.from(normalizedSig + sigPad, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(cert, signature)) {
    return { ok: false, status: 401, error: 'Firma de sesión inválida.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.sub || !payload.exp || payload.exp <= nowSec || (payload.iat && payload.iat > nowSec + 120)) {
    return { ok: false, status: 401, error: 'Tu sesión expiró. Recargá la página e intentá nuevamente.' };
  }
  if (
    FIREBASE_PROJECT_ID &&
    (payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`)
  ) {
    return { ok: false, status: 401, error: 'Token emitido para un proyecto no autorizado.' };
  }

  const email = (payload.email || '').trim().toLowerCase();
  if (!payload.email_verified || !AI_ALLOWED_EMAILS.has(email)) {
    return {
      ok: false,
      status: 403,
      error: 'El Asistente IA no está habilitado para tu cuenta.',
    };
  }

  return { ok: true, email, uid: payload.sub };
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/ai/workflow', async (req, res) => {
    try {
      const authResult = await verifyAuthorizedAiCaller(req.headers.authorization);
      if (!authResult.ok) {
        return res.status(authResult.status).json({ error: authResult.error });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'No se encontró GEMINI_API_KEY en el servidor. Configurala en Settings > Secrets.',
        });
      }

      const {
        prompt,
        workspaceName = 'Espacio Personal',
        tasks = [],
        weeklyPomodoros = 0,
        history = [],
        todayDate = new Date().toISOString().slice(0, 10),
      } = req.body as {
        prompt?: string;
        workspaceName?: string;
        tasks?: AssistantTaskContext[];
        weeklyPomodoros?: number;
        history?: AssistantHistoryItem[];
        todayDate?: string;
      };

      if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
        return res.status(400).json({ error: 'El mensaje para el asistente no puede estar vacío.' });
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
        return res.status(502).json({ error: 'El asistente no devolvió una respuesta legible.' });
      }

      const parsed = JSON.parse(rawText);
      return res.json({
        reply: typeof parsed.reply === 'string' ? parsed.reply : 'Listo, revisá las sugerencias.',
        suggestedTasks: Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks : [],
        reclassifications: Array.isArray(parsed.reclassifications) ? parsed.reclassifications : [],
      });
    } catch (error: unknown) {
      console.error('Error en /api/ai/workflow:', error);
      const message = error instanceof Error ? error.message : 'Error interno consultando a Gemini.';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/task-assist', async (req, res) => {
    try {
      const authResult = await verifyAuthorizedAiCaller(req.headers.authorization);
      if (!authResult.ok) {
        return res.status(authResult.status).json({ error: authResult.error });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'No se encontró GEMINI_API_KEY en el servidor. Configurala en Settings > Secrets.',
        });
      }

      const body = req.body as {
        action?: 'generate_description' | 'summarize_comments';
        title?: string;
        taskTitle?: string;
        description?: string;
        taskDescription?: string;
        context?: string;
        quadrant?: string;
        comments?: Array<{ authorName?: string; author?: string; text: string }>;
      };

      const action = body.action;
      const title = (body.title || body.taskTitle || '').trim();
      const description = (body.description || body.taskDescription || '').trim();
      const context = (body.context || '').trim();
      const quadrant = (body.quadrant || 'do').trim();
      const comments = Array.isArray(body.comments) ? body.comments : [];

      if (action === 'generate_description') {
        if (!title) {
          return res.status(400).json({ error: 'Necesitamos un título para generar la descripción.' });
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
        return res.json({ result: interaction.output_text?.trim() || '' });
      }

      if (action === 'summarize_comments') {
        const safeComments = comments.slice(-30);
        if (safeComments.length === 0) {
          return res.status(400).json({ error: 'No hay comentarios en esta tarea para resumir.' });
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
        return res.json({ result: interaction.output_text?.trim() || '' });
      }

      return res.status(400).json({ error: 'Acción de IA no soportada.' });
    } catch (error: unknown) {
      console.error('Error en /api/ai/task-assist:', error);
      const message = error instanceof Error ? error.message : 'Error interno consultando a Gemini.';
      return res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pomotask server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Pomotask server:', err);
  process.exit(1);
});
