import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildUserActivityAnalytics } from '../components/admin/activityAnalytics';
import { ActivityLog, RegisteredUser, UserSessionConfig } from '../services/adminService';

describe('Activity Dashboard Per-User Analytics', () => {
  const now = new Date('2026-12-21T12:00:00Z').getTime();

  const users: RegisteredUser[] = [
    {
      id: 'u1',
      username: 'maria',
      name: 'Maria Silva',
      role: 'user',
      createdAt: '2026-01-01T00:00:00Z',
      isActive: true,
      hasCustomPermissions: false,
    },
    {
      id: 'u2',
      username: 'joao',
      name: 'João Souza',
      role: 'manager',
      createdAt: '2026-01-01T00:00:00Z',
      isActive: true,
      hasCustomPermissions: false,
    },
  ];

  const sessions: Record<string, UserSessionConfig> = {
    maria: {
      sessionId: 'maria',
      role: 'user',
      customName: 'Maria Silva',
      firstSeen: '2026-01-01T00:00:00Z',
      lastSeen: '2026-12-21T11:59:00Z',
      formattedFirstSeen: '01/01/2026 00:00',
      formattedLastSeen: '21/12/2026 08:59',
      loginCount: 12,
      isOnline: true,
    },
    joao: {
      sessionId: 'joao',
      role: 'manager',
      customName: 'João Souza',
      firstSeen: '2026-01-01T00:00:00Z',
      lastSeen: '2026-12-19T10:00:00Z',
      formattedFirstSeen: '01/01/2026 00:00',
      formattedLastSeen: '19/12/2026 07:00',
      loginCount: 4,
      isOnline: false,
    },
  };

  const logs: ActivityLog[] = [
    {
      id: 'l1',
      timestamp: '2026-12-21T11:50:00Z',
      formattedDate: '21/12/2026 08:50',
      userRole: 'user',
      category: 'BUSCA',
      action: 'Buscou endereço',
      sessionId: '@maria',
    },
    {
      id: 'l2',
      timestamp: '2026-12-21T11:40:00Z',
      formattedDate: '21/12/2026 08:40',
      userRole: 'user',
      category: 'EXPORTACAO',
      action: 'Exportou GPKG',
      sessionId: 'maria',
      actorId: 'u1',
    },
    {
      id: 'l3',
      timestamp: '2026-12-21T11:30:00Z',
      formattedDate: '21/12/2026 08:30',
      userRole: 'user',
      category: 'BUSCA',
      action: 'Buscou município',
      sessionId: '@maria',
    },
    {
      id: 'l4',
      timestamp: '2026-12-18T10:00:00Z',
      formattedDate: '18/12/2026 07:00',
      userRole: 'manager',
      category: 'FEICAO',
      action: 'Selecionou feição',
      sessionId: '@joao',
    },
  ];

  test('ranks users by total actions and unifies @username and actorId entries', () => {
    const stats = buildUserActivityAnalytics(logs, users, sessions, 'TODOS', now);

    assert.equal(stats.totalActions, 4);
    assert.equal(stats.activeUsersCount, 2);
    assert.equal(stats.avgActionsPerUser, 2);
    assert.equal(stats.topUser?.displayName, 'Maria Silva');
    assert.equal(stats.topUser?.totalActions, 3);
    assert.equal(stats.topUser?.categories.BUSCA, 2);
    assert.equal(stats.topUser?.categories.EXPORTACAO, 1);
    assert.equal(stats.topUser?.loginCount, 12);
    assert.equal(stats.topUser?.isOnline, true);

    assert.equal(stats.userSummaries[1].displayName, 'João Souza');
    assert.equal(stats.userSummaries[1].totalActions, 1);
  });

  test('filters analytics accurately by period (HOJE vs 7DIAS)', () => {
    const todayStats = buildUserActivityAnalytics(logs, users, sessions, 'HOJE', now);
    assert.equal(todayStats.totalActions, 3);
    assert.equal(todayStats.activeUsersCount, 1);
    assert.equal(todayStats.topUser?.displayName, 'Maria Silva');

    const weekStats = buildUserActivityAnalytics(logs, users, sessions, '7DIAS', now);
    assert.equal(weekStats.totalActions, 4);
    assert.equal(weekStats.activeUsersCount, 2);
  });
});
