import { useCallback, useRef, useState } from 'react';
import { clearCachedGoogleToken, getCachedGoogleToken } from '../lib/firebase';
import { fetchGoogleCalendarEvents, WorkspaceAuthError } from '../lib/workspaceApi';
import type { GoogleCalendarEvent, GoogleCalendarListEntry } from '../types/pomotask';

export function useGoogleCalendar(googleToken: string | null, setGoogleToken: (token: string | null) => void) {
  const latest = useRef(0);
  // Google Calendar state
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>([]);
  const [googleCalendars, setGoogleCalendars] = useState<GoogleCalendarListEntry[]>([]);
  const [needsCalendarListReconnect, setNeedsCalendarListReconnect] = useState(false);
  const [isLoadingGoogleEvents, setIsLoadingGoogleEvents] = useState(false);
  const [googleEventsError, setGoogleEventsError] = useState<string | null>(null);

  const resetCalendar = useCallback(() => {
    latest.current++;
    setGoogleEvents([]);
    setGoogleCalendars([]);
    setNeedsCalendarListReconnect(false);
    setIsLoadingGoogleEvents(false);
    setGoogleEventsError(null);
  }, []);

  // Google Calendar loader (fetches ALL user calendars across a wide rolling window)
  const handleRefreshGoogleEvents = useCallback(
    async (referenceDate: Date) => {
      const request = ++latest.current;
      const token = googleToken || getCachedGoogleToken();
      if (!token) {
        setIsLoadingGoogleEvents(false);
        setGoogleEventsError(
          'Conectá tu cuenta de Google para visualizar y sincronizar todos tus eventos y reuniones de Google Calendar.'
        );
        return;
      }
      setIsLoadingGoogleEvents(true);
      setGoogleEventsError(null);
      try {
        const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
        start.setDate(start.getDate() - 14);
        const end = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 2, 15, 23, 59, 59);
        const result = await fetchGoogleCalendarEvents(
          token,
          start.toISOString(),
          end.toISOString()
        );
        if (request !== latest.current) return;
        setGoogleEvents(result.events);
        setGoogleCalendars(result.calendars);
        setNeedsCalendarListReconnect(result.needsCalendarListReconnect);
      } catch (err) {
        if (request !== latest.current) return;
        if (err instanceof WorkspaceAuthError) {
          clearCachedGoogleToken();
          setGoogleToken(null);
        }
        setGoogleEventsError(
          err instanceof Error ? err.message : 'No se pudieron cargar los eventos de Google Calendar.'
        );
      } finally {
        if (request === latest.current) setIsLoadingGoogleEvents(false);
      }
    },
    [googleToken, setGoogleToken]
  );

  return {
    googleEvents, setGoogleEvents, googleCalendars, needsCalendarListReconnect,
    isLoadingGoogleEvents, googleEventsError, setGoogleEventsError,
    handleRefreshGoogleEvents, resetCalendar,
  };
}
