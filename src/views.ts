import { lazy } from 'react';

export const EisenhowerMatrixView = lazy(() => import('./components/EisenhowerMatrixView').then(m => ({ default: m.EisenhowerMatrixView })));
export const PomodoroView = lazy(() => import('./components/PomodoroView').then(m => ({ default: m.PomodoroView })));
export const MondayPlannerView = lazy(() => import('./components/MondayPlannerView').then(m => ({ default: m.MondayPlannerView })));
export const MessagingView = lazy(() => import('./components/MessagingView').then(m => ({ default: m.MessagingView })));
export const GroupsRolesView = lazy(() => import('./components/GroupsRolesView').then(m => ({ default: m.GroupsRolesView })));
export const AnalyticsHistoryView = lazy(() => import('./components/AnalyticsHistoryView').then(m => ({ default: m.AnalyticsHistoryView })));
export const AiAssistantView = lazy(() => import('./components/AiAssistantView').then(m => ({ default: m.AiAssistantView })));
export const GtdInboxView = lazy(() => import('./components/GtdInboxView').then(m => ({ default: m.GtdInboxView })));
export const AutomationsView = lazy(() => import('./components/AutomationsView').then(m => ({ default: m.AutomationsView })));
