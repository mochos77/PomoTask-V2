import { useEffect, useRef } from 'react';

export type NavTab =
  | 'board'
  | 'timebox'
  | 'timeline'
  | 'today'
  | 'inbox'
  | 'eisenhower'
  | 'planner'
  | 'gcalendar'
  | 'pomodoro'
  | 'automations'
  | 'analytics'
  | 'chat'
  | 'groups'
  | 'collaborators'
  | 'assistant';

export function useBackNavigation(
  activeTab: NavTab,
  setActiveTab: (tab: NavTab) => void,
  showToast: (message: string) => void,
  overlays: Array<false | (() => void)>,
) {
  // ==================== MOBILE GESTURE & BROWSER BACK NAVIGATION GUARD ====================
  // Keeps in-app back swipes closing drawers/modals/menus or returning to previous tabs,
  // and requires a second swipe within 2.2s on the home view before exiting the app.
  const tabHistoryRef = useRef<NavTab[]>([]);
  const prevActiveTabRef = useRef<NavTab>(activeTab);
  const isNavigatingBackTabRef = useRef(false);
  const lastExitPromptMsRef = useRef(0);
  const allowingBrowserExitRef = useRef(false);

  useEffect(() => {
    const prev = prevActiveTabRef.current;
    if (prev !== activeTab) {
      if (isNavigatingBackTabRef.current) {
        isNavigatingBackTabRef.current = false;
      } else {
        const stack = tabHistoryRef.current;
        if (stack[stack.length - 1] !== prev) {
          stack.push(prev);
          if (stack.length > 15) stack.shift();
        }
      }
      prevActiveTabRef.current = activeTab;
    }
  }, [activeTab]);

  const backNavSnapshotRef = useRef({ activeTab, overlays });
  backNavSnapshotRef.current = { activeTab, overlays };

  useEffect(() => {
    if (typeof window === 'undefined' || !window.history) return;

    const pushGuardState = () => {
      try {
        window.history.pushState({ pomotaskGuard: true }, '');
      } catch {
        // Ignore restricted history contexts
      }
    };

    try {
      if (!window.history.state?.pomotaskGuard) {
        window.history.replaceState(
          { ...(window.history.state || {}), pomotaskBase: true },
          ''
        );
        pushGuardState();
      }
    } catch {
      // Ignore restricted history contexts
    }

    const handlePopState = () => {
      if (allowingBrowserExitRef.current) {
        return;
      }

      const snap = backNavSnapshotRef.current;

      // 1. Close topmost open modal, drawer, overlay, or mobile menu first
      const top = snap.overlays.find(Boolean);
      if (top) {
        top();
        pushGuardState();
        return;
      }

      // 2. Navigate back to previous tab or home view
      if (tabHistoryRef.current.length > 0) {
        const previousTab = tabHistoryRef.current.pop()!;
        isNavigatingBackTabRef.current = true;
        setActiveTab(previousTab);
        pushGuardState();
        return;
      }
      if (snap.activeTab !== 'board') {
        isNavigatingBackTabRef.current = true;
        setActiveTab('board');
        pushGuardState();
        return;
      }

      // 3. On home view with no open overlays: require double-back within 2.2s to exit
      const now = Date.now();
      if (now - lastExitPromptMsRef.current <= 2200) {
        allowingBrowserExitRef.current = true;
        window.history.back();
        return;
      }
      lastExitPromptMsRef.current = now;
      pushGuardState();
      showToast('Deslizá atrás otra vez para salir de PomoTask.');
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [showToast, setActiveTab]);
}
