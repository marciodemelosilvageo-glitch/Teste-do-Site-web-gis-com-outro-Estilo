import { ActivityLog, RegisteredUser, UserSessionConfig } from '../../services/adminService';

export type ActivityPeriodFilter = 'TODOS' | 'HOJE' | '7DIAS' | '30DIAS';

export interface UserActivitySummary {
  userKey: string;
  sessionIds: string[];
  displayName: string;
  username: string;
  role: string;
  isAnonymous: boolean;
  isOnline: boolean;
  loginCount: number;
  lastSeen?: string;
  lastActionAt: string;
  totalActions: number;
  categories: Record<string, number>;
  dailyCounts: Array<{ dateKey: string; label: string; count: number }>;
  recentLogs: ActivityLog[];
}

export interface ActivityDashboardStats {
  totalActions: number;
  activeUsersCount: number;
  avgActionsPerUser: number;
  topUser: UserActivitySummary | null;
  categoryTotals: Array<{ category: string; count: number; pct: number }>;
  dailySeries: Array<{ dateKey: string; label: string; count: number }>;
  userSummaries: UserActivitySummary[];
}

const KNOWN_CATEGORIES = ['BUSCA', 'FEICAO', 'EXPORTACAO', 'MEDICAO', 'ACESSO', 'ADMIN'] as const;

function normalizeHandle(raw: string | undefined): string {
  return (raw || '').trim().toLowerCase().replace(/^@+/, '');
}

function toLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildLastNDaysBuckets(days: number, nowMs: number): Array<{ dateKey: string; label: string }> {
  const list: Array<{ dateKey: string; label: string }> = [];
  const oneDay = 24 * 60 * 60 * 1000;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * oneDay);
    const dateKey = toLocalDateKey(d.getTime());
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    list.push({ dateKey, label });
  }
  return list;
}

export function filterLogsByPeriod(
  logs: ActivityLog[],
  period: ActivityPeriodFilter,
  nowMs: number = Date.now()
): ActivityLog[] {
  if (period === 'TODOS') return logs;
  const oneDay = 24 * 60 * 60 * 1000;
  const maxAge = period === 'HOJE' ? oneDay : period === '7DIAS' ? 7 * oneDay : 30 * oneDay;

  return logs.filter(log => {
    const ts = new Date(log.timestamp).getTime();
    if (Number.isNaN(ts)) return true;
    return nowMs - ts <= maxAge;
  });
}

/**
 * Resolves a log entry to a canonical user identity using registeredUsers and userSessions.
 */
export function resolveLogUserIdentity(
  log: ActivityLog,
  registeredUsers: RegisteredUser[] = [],
  userSessions: Record<string, UserSessionConfig> = {}
): {
  userKey: string;
  displayName: string;
  username: string;
  role: string;
  isAnonymous: boolean;
  isOnline: boolean;
  loginCount: number;
  lastSeen?: string;
} {
  const sessionRaw = log.sessionId || '';
  const sessionNorm = normalizeHandle(sessionRaw);

  // 1. Match registered user by actorId or username
  const regUser = registeredUsers.find(u => {
    if (log.actorId && u.id === log.actorId) return true;
    if (sessionNorm && normalizeHandle(u.username) === sessionNorm) return true;
    return false;
  });

  // 2. Match session config by sessionId, @sessionId, or authUid
  const sess =
    userSessions[sessionRaw] ||
    userSessions[sessionNorm] ||
    userSessions[`@${sessionNorm}`] ||
    Object.values(userSessions).find(
      s =>
        (log.actorId && s.authUid === log.actorId) ||
        (sessionNorm && normalizeHandle(s.sessionId) === sessionNorm)
    );

  if (regUser) {
    const uname = normalizeHandle(regUser.username);
    return {
      userKey: `user:${regUser.id || uname}`,
      displayName: regUser.name || sess?.customName || regUser.username,
      username: uname ? `@${uname}` : regUser.username,
      role: regUser.role || log.userRole || 'user',
      isAnonymous: false,
      isOnline: Boolean(sess?.isOnline),
      loginCount: sess?.loginCount ?? 1,
      lastSeen: sess?.lastSeen,
    };
  }

  if (sess) {
    const cleanSess = normalizeHandle(sess.sessionId);
    const isAnon = Boolean(sess.isAnonymous || cleanSess.startsWith('anon_') || cleanSess.startsWith('visitante'));
    return {
      userKey: `sess:${sess.authUid || cleanSess || sessionRaw}`,
      displayName: sess.customName || (isAnon ? `Visitante (${cleanSess.slice(-6) || 'web'})` : sess.sessionId),
      username: cleanSess ? `@${cleanSess}` : sess.sessionId,
      role: (sess.role as string) || log.userRole || 'user',
      isAnonymous: isAnon,
      isOnline: Boolean(sess.isOnline),
      loginCount: sess.loginCount ?? 1,
      lastSeen: sess.lastSeen,
    };
  }

  const fallbackLabel = sessionRaw || log.actorId || 'desconhecido';
  const isAnon = sessionNorm.startsWith('anon_') || sessionNorm.startsWith('visitante');
  return {
    userKey: `raw:${sessionNorm || log.actorId || fallbackLabel}`,
    displayName: isAnon ? `Visitante (${sessionNorm.slice(-6) || 'web'})` : fallbackLabel,
    username: sessionNorm ? `@${sessionNorm}` : fallbackLabel,
    role: log.userRole || 'user',
    isAnonymous: isAnon,
    isOnline: false,
    loginCount: 1,
    lastSeen: undefined,
  };
}

/**
 * Aggregates activity logs into per-user rankings, category totals, and daily trends.
 */
export function buildUserActivityAnalytics(
  logs: ActivityLog[],
  registeredUsers: RegisteredUser[] = [],
  userSessions: Record<string, UserSessionConfig> = {},
  period: ActivityPeriodFilter = 'TODOS',
  nowMs: number = Date.now()
): ActivityDashboardStats {
  const scopedLogs = filterLogsByPeriod(logs, period, nowMs);
  const buckets14 = buildLastNDaysBuckets(14, nowMs);
  const bucketSet = new Set(buckets14.map(b => b.dateKey));

  const globalCatCounts: Record<string, number> = {};
  const globalDailyCounts: Record<string, number> = {};
  const userMap = new Map<
    string,
    {
      summary: Omit<UserActivitySummary, 'dailyCounts'>;
      dailyMap: Record<string, number>;
      sessionIdSet: Set<string>;
    }
  >();

  for (const log of scopedLogs) {
    const cat = (log.category || 'ACESSO').toUpperCase();
    globalCatCounts[cat] = (globalCatCounts[cat] || 0) + 1;

    const ts = new Date(log.timestamp).getTime();
    const dateKey = Number.isNaN(ts) ? '' : toLocalDateKey(ts);
    if (dateKey && bucketSet.has(dateKey)) {
      globalDailyCounts[dateKey] = (globalDailyCounts[dateKey] || 0) + 1;
    }

    const identity = resolveLogUserIdentity(log, registeredUsers, userSessions);
    let entry = userMap.get(identity.userKey);
    if (!entry) {
      entry = {
        summary: {
          userKey: identity.userKey,
          sessionIds: [],
          displayName: identity.displayName,
          username: identity.username,
          role: identity.role,
          isAnonymous: identity.isAnonymous,
          isOnline: identity.isOnline,
          loginCount: identity.loginCount,
          lastSeen: identity.lastSeen,
          lastActionAt: log.timestamp,
          totalActions: 0,
          categories: {},
          recentLogs: [],
        },
        dailyMap: {},
        sessionIdSet: new Set<string>(),
      };
      userMap.set(identity.userKey, entry);
    }

    if (log.sessionId) entry.sessionIdSet.add(log.sessionId);
    entry.summary.totalActions += 1;
    entry.summary.categories[cat] = (entry.summary.categories[cat] || 0) + 1;

    if (new Date(log.timestamp).getTime() > new Date(entry.summary.lastActionAt).getTime()) {
      entry.summary.lastActionAt = log.timestamp;
    }
    if (dateKey && bucketSet.has(dateKey)) {
      entry.dailyMap[dateKey] = (entry.dailyMap[dateKey] || 0) + 1;
    }
    if (entry.summary.recentLogs.length < 8) {
      entry.summary.recentLogs.push(log);
    }
  }

  const userSummaries: UserActivitySummary[] = Array.from(userMap.values())
    .map(({ summary, dailyMap, sessionIdSet }) => ({
      ...summary,
      sessionIds: Array.from(sessionIdSet),
      dailyCounts: buckets14.map(b => ({
        dateKey: b.dateKey,
        label: b.label,
        count: dailyMap[b.dateKey] || 0,
      })),
    }))
    .sort((a, b) => b.totalActions - a.totalActions);

  const totalActions = scopedLogs.length;
  const activeUsersCount = userSummaries.length;
  const avgActionsPerUser = activeUsersCount > 0 ? Math.round((totalActions / activeUsersCount) * 10) / 10 : 0;

  const allCatKeys = Array.from(new Set([...KNOWN_CATEGORIES, ...Object.keys(globalCatCounts)]));
  const categoryTotals = allCatKeys
    .map(cat => ({
      category: cat,
      count: globalCatCounts[cat] || 0,
      pct: totalActions > 0 ? Math.round(((globalCatCounts[cat] || 0) / totalActions) * 100) : 0,
    }))
    .filter(c => c.count > 0)
    .sort((a, b) => b.count - a.count);

  const dailySeries = buckets14.map(b => ({
    dateKey: b.dateKey,
    label: b.label,
    count: globalDailyCounts[b.dateKey] || 0,
  }));

  return {
    totalActions,
    activeUsersCount,
    avgActionsPerUser,
    topUser: userSummaries[0] || null,
    categoryTotals,
    dailySeries,
    userSummaries,
  };
}
