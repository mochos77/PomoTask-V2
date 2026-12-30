import type {
  GoogleCalendarEvent,
  GoogleCalendarListEntry,
  GmailPreviewMessage,
  GoogleDriveFile,
} from '../types/pomotask';

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface AllGoogleCalendarEventsResult {
  events: GoogleCalendarEvent[];
  calendars: GoogleCalendarListEntry[];
  needsCalendarListReconnect: boolean;
}

export async function fetchGoogleCalendarEvents(
  accessToken: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<AllGoogleCalendarEventsResult> {
  let calendars: GoogleCalendarListEntry[] = [];
  let needsCalendarListReconnect = false;

  // 1. Attempt to fetch all calendars the user has access to (primary, secondary, shared, holidays, etc.)
  const listRes = await fetch(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=freeBusyReader&showHidden=false&maxResults=100',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.ok) {
    const listData = (await listRes.json()) as { items?: GoogleCalendarListEntry[] };
    calendars = (listData.items || []).filter((c) => Boolean(c.id));
  } else if (listRes.status === 401 || listRes.status === 403) {
    // Fallback to primary calendar if token hasn't re-consented calendarlist.readonly yet
    needsCalendarListReconnect = true;
    calendars = [
      {
        id: 'primary',
        summary: 'Calendario principal',
        backgroundColor: '#059669',
        primary: true,
        accessRole: 'owner',
        selected: true,
      },
    ];
  } else {
    calendars = [
      {
        id: 'primary',
        summary: 'Calendario principal',
        backgroundColor: '#059669',
        primary: true,
        accessRole: 'owner',
        selected: true,
      },
    ];
  }

  if (calendars.length === 0) {
    calendars = [
      {
        id: 'primary',
        summary: 'Calendario principal',
        backgroundColor: '#059669',
        primary: true,
        accessRole: 'owner',
        selected: true,
      },
    ];
  }

  // 2. Fetch events across ALL discovered calendars in parallel
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  let primaryAuthFailed = false;
  let primaryAuthStatus = 401;

  const perCalendarEvents = await Promise.all(
    calendars.map(async (cal) => {
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          cal.id
        )}/events?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (res.status === 401 || res.status === 403) {
        if (cal.primary || cal.id === 'primary') {
          primaryAuthFailed = true;
          primaryAuthStatus = res.status;
        }
        return [] as GoogleCalendarEvent[];
      }
      if (!res.ok) {
        return [] as GoogleCalendarEvent[];
      }

      const data = (await res.json()) as { items?: GoogleCalendarEvent[] };
      const items = Array.isArray(data.items) ? data.items : [];
      const canEdit = cal.accessRole === 'owner' || cal.accessRole === 'writer';

      return items
        .filter((ev) => ev.status !== 'cancelled')
        .map((ev) => ({
          ...ev,
          calendarId: cal.id,
          calendarName: cal.primary ? 'Principal' : cal.summary || cal.id,
          calendarColor: cal.backgroundColor || '#059669',
          canEdit,
        }));
    })
  );

  if (primaryAuthFailed) {
    throw new WorkspaceAuthError(
      'Tu sesión de Google Calendar expiró o requiere reconexión. Volvé a conectar con Google.',
      primaryAuthStatus
    );
  }

  const allEvents = perCalendarEvents.flat().sort((a, b) => {
    const aMs = new Date(a.start.dateTime || `${a.start.date}T00:00:00`).getTime();
    const bMs = new Date(b.start.dateTime || `${b.start.date}T00:00:00`).getTime();
    return aMs - bMs;
  });

  return {
    events: allEvents,
    calendars,
    needsCalendarListReconnect,
  };
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    description: string;
    dateStr: string;
    startTime?: string;
    durationMinutes?: number;
    timeZone?: string;
    calendarId?: string;
    location?: string;
    attendeesEmails?: string[];
    addGoogleMeet?: boolean;
  }
): Promise<GoogleCalendarEvent> {
  const baseDate = params.dateStr || new Date().toISOString().slice(0, 10);
  const startTime = (params.startTime || '09:00').slice(0, 5);
  const duration = Math.max(5, Math.round(params.durationMinutes || 50));
  const targetCalendarId = params.calendarId || 'primary';
  const timeZone = params.timeZone || 'America/Argentina/Buenos_Aires';

  // Compute end date/time purely via UTC arithmetic on wall-clock digits so browser timezone never shifts it
  const [y, m, d] = baseDate.split('-').map(Number);
  const [hh, mm] = startTime.split(':').map(Number);
  const wallStartMs = Date.UTC(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0);
  const wallEnd = new Date(wallStartMs + duration * 60 * 1000);
  const endDateStr = `${wallEnd.getUTCFullYear()}-${String(wallEnd.getUTCMonth() + 1).padStart(2, '0')}-${String(wallEnd.getUTCDate()).padStart(2, '0')}`;
  const endTimeStr = `${String(wallEnd.getUTCHours()).padStart(2, '0')}:${String(wallEnd.getUTCMinutes()).padStart(2, '0')}`;

  const body: Record<string, unknown> = {
    summary: params.summary,
    description: params.description,
    start: { dateTime: `${baseDate}T${startTime}:00`, timeZone },
    end: { dateTime: `${endDateStr}T${endTimeStr}:00`, timeZone },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 15 },
        { method: 'email', minutes: 60 },
      ],
    },
  };

  if (params.location?.trim()) {
    body.location = params.location.trim();
  }

  const cleanAttendees = (params.attendeesEmails || [])
    .map((e) => e.trim())
    .filter((e) => e.includes('@'));
  if (cleanAttendees.length > 0) {
    body.attendees = cleanAttendees.map((email) => ({ email }));
  }

  if (params.addGoogleMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `pmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  const queryStr = params.addGoogleMeet ? '?conferenceDataVersion=1' : '';
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      targetCalendarId
    )}/events${queryStr}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError(
      'Tu sesión de Google Calendar expiró. Volvé a conectar con Google.',
      res.status
    );
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`No se pudo crear el evento en Google Calendar (${res.status}): ${errText}`);
  }

  const created = (await res.json()) as GoogleCalendarEvent;
  return {
    ...created,
    calendarId: targetCalendarId,
    calendarName: targetCalendarId === 'primary' ? 'Principal' : targetCalendarId,
    calendarColor: '#059669',
    canEdit: true,
  };
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  eventId: string,
  calendarId = 'primary'
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError('Sesión de Google Calendar expirada.', res.status);
  }
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`No se pudo eliminar el evento (${res.status}).`);
  }
}

export async function fetchRecentGmailMessages(
  accessToken: string,
  maxResults = 12
): Promise<GmailPreviewMessage[]> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&labelIds=INBOX`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.status === 401 || listRes.status === 403) {
    throw new WorkspaceAuthError(
      'Necesitás reconectar con Google para otorgar permiso de lectura de Gmail.',
      listRes.status
    );
  }
  if (!listRes.ok) {
    throw new Error(`Error al listar correos de Gmail (${listRes.status}).`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages || []).slice(0, maxResults);
  if (ids.length === 0) return [];

  const detailed = await Promise.all(
    ids.map(async ({ id }) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as {
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        subject: getHeader('Subject') || '(Sin asunto)',
        from: getHeader('From') || 'Remitente desconocido',
        date: getHeader('Date') || '',
        snippet: msg.snippet || '',
      } as GmailPreviewMessage;
    })
  );

  return detailed.filter((m): m is GmailPreviewMessage => m !== null);
}

export async function searchGoogleDriveFiles(
  accessToken: string,
  queryText = ''
): Promise<GoogleDriveFile[]> {
  const cleanQ = queryText.trim().replace(/'/g, "\\'");
  const qClause = cleanQ
    ? `trashed = false and name contains '${cleanQ}'`
    : 'trashed = false';
  const params = new URLSearchParams({
    pageSize: '20',
    q: qClause,
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,webViewLink,modifiedTime)',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError(
      'Reconectá tu cuenta de Google para habilitar el explorador de Google Drive.',
      res.status
    );
  }
  if (!res.ok) {
    throw new Error(`Error al consultar Google Drive (${res.status}).`);
  }

  const data = (await res.json()) as { files?: GoogleDriveFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

function encodeBase64UrlUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(subject: string): string {
  const bytes = new TextEncoder().encode(subject);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export async function sendGmailNotification(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<void> {
  const rawMessage = [
    `To: ${params.to.trim()}`,
    `Subject: ${encodeMimeHeaderUtf8(params.subject.trim())}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodeBase64UrlUtf8(rawMessage) }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError(
      'Tu sesión de Gmail expiró o requiere permisos. Volvé a conectar con Google.',
      res.status
    );
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error al enviar correo por Gmail (${res.status}): ${errText}`);
  }
}

export async function requestBrowserPushPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return Notification.requestPermission();
}

export function triggerBrowserPushNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // Ignore Notification constructor restriction in nested iframes
    }
  }
}

export function playPomodoroChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (document.documentElement.dataset.design === 'editorial') {
      if (localStorage.getItem('inkBell') !== 'off') {
        [690, 1384, 2012, 2800].forEach((frequency, index) => {
          const tone = ctx.createOscillator(), envelope = ctx.createGain();
          tone.frequency.value = frequency;
          envelope.gain.setValueAtTime(.12/(index+1), ctx.currentTime);
          envelope.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime+1.8/(1+index*.6));
          tone.connect(envelope).connect(ctx.destination);
          tone.start();
          tone.stop(ctx.currentTime+1.85);
        });
      }
      window.setTimeout(() => void ctx.close(), 2000);
      return;
    }
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.16);
      osc.stop(ctx.currentTime + idx * 0.16 + 0.38);
    });
  } catch {
    // Ignore audio context autoplay errors
  }
}

// Gentle Web Audio ambient brown noise for Deep Work focus mode
let focusNoiseCtx: AudioContext | null = null;
let focusNoiseGain: GainNode | null = null;
export function setDeepWorkAmbientSound(enabled: boolean, volume = 0.55, scene = 'Lluvia'): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.max(0, Math.min(1, volume));
  const mappedGain = clamped * 0.14;
  if (!enabled) {
    if (focusNoiseCtx) {
      void focusNoiseCtx.close();
      focusNoiseCtx = null;
      focusNoiseGain = null;
    }
    return;
  }
  try {
    if (focusNoiseCtx && focusNoiseGain) {
      focusNoiseGain.gain.setTargetAtTime(mappedGain, focusNoiseCtx.currentTime, 0.05);
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const underwater = document.documentElement.dataset.design === 'submarino';
    const editorial = document.documentElement.dataset.design === 'editorial';
    const bufferSize = ctx.sampleRate * (underwater || editorial ? 16 : 2);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 1.8;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = underwater ? 480 : 320;
    if (editorial) {
      const fire = scene === 'Chimenea', pen = scene === 'Escritura', cafe = scene === 'Cafetería';
      filter.frequency.value = fire ? 3000 : pen ? 4500 : cafe ? 1300 : 2300;
      for (let i = 0; i < data.length; i++) {
        const t = i / ctx.sampleRate;
        if (scene === 'Lluvia') data[i] += (Math.random()-.5)*.25;
        else if (cafe) data[i] *= 1.2+.3*Math.sin(3*t)+.24*Math.sin(5*t);
        else if (!fire) data[i] *= .24;
      }
      // Short filtered bursts model page turns, pen strokes, ceramic taps and embers.
      const count = fire ? 87 : pen ? 72 : cafe ? 14 : scene === 'Biblioteca' ? 4 : 0;
      for (let i=0;i<count;i++) {
        const start = Math.floor(Math.random()*data.length);
        const duration = fire ? .025 : pen ? .06+Math.random()*.14 : cafe ? .14 : .54;
        const hz = 750+Math.random()*390;
        for (let j=0;j<duration*ctx.sampleRate;j++) {
          const t = j/ctx.sampleRate, u = t/duration, noise = Math.random()-.5;
          data[(start+j)%data.length] += cafe ? .16*Math.sin(2*Math.PI*hz*t)*Math.exp(-6*u)
            : fire ? noise*Math.exp(-6*u) : noise*Math.sin(Math.PI*u)*(pen ? .32 : .19);
        }
      }
    }
    if (underwater) {
      // Short, upward-sliding bubble resonances over the filtered water noise.
      for (let bubble = 0; bubble < 30; bubble++) {
        const start = Math.floor(Math.random() * bufferSize);
        const hz = 190 + 360 * Math.random();
        for (let j = 0; j < ctx.sampleRate * 0.18; j++) {
          const t = j / ctx.sampleRate;
          data[(start + j) % bufferSize] += 0.14 * Math.exp(-35*t) *
            Math.sin(2*Math.PI*hz*t*(1+1.8*t));
        }
      }
      const swell = ctx.createOscillator();
      const depth = ctx.createGain();
      swell.frequency.value = 0.11;
      depth.gain.value = 180;
      swell.connect(depth).connect(filter.frequency);
      swell.start();
    }

    const gain = ctx.createGain();
    gain.gain.value = mappedGain;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    focusNoiseCtx = ctx;
    focusNoiseGain = gain;
  } catch {
    // Ignore autoplay errors
  }
}
