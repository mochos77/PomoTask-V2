import { useEffect, useLayoutEffect, useRef, useState } from 'react';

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

export type PlanView = 'table' | 'kanban' | 'gantt' | 'calendar';

export function useBackNavigation(
  activeTab: NavTab,
  setActiveTab: (tab: NavTab) => void,
  showToast: (message: string) => void,
  userId: string | undefined,
  overlays: Array<false | (() => void)>,
) {
  // ==================== MOBILE GESTURE & BROWSER BACK NAVIGATION GUARD ====================
  // Keeps in-app back swipes closing drawers/modals/menus or returning to previous tabs,
  // and requires a second swipe within 2.2s on the home view before exiting the app.
  const [plan, setPlan] = useState<PlanView>(() => {
    const value = new URLSearchParams(location.search).get('plan');
    return value === 'table' || value === 'gantt' || value === 'calendar' ? value : 'kanban';
  });
  const [history, setHistory] = useState({ userId, tabs: [{activeTab, plan}], index: 0 });
  useLayoutEffect(() => {
    setHistory(current => {
      if (current.userId !== userId) return { userId, tabs: [{activeTab, plan}], index: 0 };
      const entry = current.tabs[current.index];
      if (entry.activeTab === activeTab && (activeTab !== 'planner' || entry.plan === plan)) return current;
      const tabs = [...current.tabs.slice(0, current.index + 1), {activeTab, plan}].slice(-50);
      return { userId, tabs, index: tabs.length - 1 };
    });
  }, [activeTab, userId, plan]);

  function step(direction: -1 | 1) {
    const index = history.index + direction;
    const tab = history.tabs[index];
    if (!tab) return false;
    setHistory({ ...history, index });
    setActiveTab(tab.activeTab);
    if (tab.activeTab === 'planner') setPlan(tab.plan);
    return true;
  }

  function back() {
    const close = overlays.find(Boolean);
    if (close) { close(); return true; }
    return step(-1);
  }

  const lastExitPromptMsRef = useRef(0);
  const allowingBrowserExitRef = useRef(false);

  const backNavSnapshotRef = useRef({ activeTab, back });
  backNavSnapshotRef.current = { activeTab, back };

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

      if (snap.back()) {
        pushGuardState();
        return;
      }
      if (snap.activeTab !== 'board') {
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

  return {
    plan, setPlan, back,
    forward: () => step(1),
    canBack: history.index > 0 || overlays.some(Boolean),
    canForward: history.index < history.tabs.length - 1 && !overlays.some(Boolean),
  };
}
