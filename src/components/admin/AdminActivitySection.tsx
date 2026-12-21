import React, { useState, useMemo } from 'react';
import {
  Activity,
  Download,
  Filter,
  Calendar,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Ban,
  Crown,
  Sliders,
  Key,
  Users,
  Globe,
  BarChart3,
  Award,
  TrendingUp,
  ChevronRight,
  X
} from 'lucide-react';
import {
  ActivityLog,
  UserSessionConfig,
  RegisteredUser,
  CapabilityAuditLog,
  CapabilityAuditAction,
  exportCapabilityAuditLogsToCSV
} from '../../services/adminService';
import { filterVisibleActivityLogs } from './AdminOverviewSection';
import {
  buildUserActivityAnalytics,
  resolveLogUserIdentity,
  UserActivitySummary
} from './activityAnalytics';
import {
  SegmentedControl,
  SearchField,
  Badge,
  AdminCard,
  StatusDot
} from './ui';

interface AdminActivitySectionProps {
  logs: ActivityLog[];
  capabilityAuditLogs?: CapabilityAuditLog[];
  registeredUsers?: RegisteredUser[];
  userSessions: Record<string, UserSessionConfig>;
  isMaster: boolean;
  canExportLogs?: boolean;
  onExportCSV: (logsToExport: ActivityLog[]) => void;
  onExportCapabilityAuditCSV?: (logsToExport: CapabilityAuditLog[]) => void;
  onClearLogs?: () => void;
}

export const filterVisibleCapabilityAuditLogs = (
  entries: CapabilityAuditLog[],
  isMaster: boolean,
  registeredUsers: RegisteredUser[] = [],
  userSessions: Record<string, UserSessionConfig> = {}
): CapabilityAuditLog[] => {
  if (isMaster) return entries;

  const masterIds = new Set<string>();
  const masterUsernames = new Set<string>();
  const teamUsernames = new Set<string>();
  const teamIds = new Set<string>();

  registeredUsers.forEach((u) => {
    const r = (u.role || '').toLowerCase();
    if (r === 'master' || r === 'admin') {
      if (u.id) masterIds.add(u.id);
      if (u.username) masterUsernames.add(u.username.toLowerCase());
    } else {
      if (u.id) teamIds.add(u.id);
      if (u.username) teamUsernames.add(u.username.toLowerCase());
    }
  });

  Object.values(userSessions).forEach((s) => {
    const r = ((s.role as string) || '').toLowerCase();
    if (r === 'master' || r === 'admin') {
      if (s.authUid) masterIds.add(s.authUid);
    }
  });

  return entries
    .filter((entry) => {
      const tId = (entry.targetId || '').toLowerCase();
      if (
        tId === 'master' ||
        tId === 'role:master' ||
        tId === 'admin' ||
        tId === 'role:admin' ||
        masterIds.has(entry.targetId) ||
        masterUsernames.has(tId)
      ) {
        return false;
      }

      const performedByMaster =
        (entry.performedBy ? masterIds.has(entry.performedBy) : false) ||
        (entry.performedByName || '').toLowerCase().includes('master');

      if (performedByMaster) {
        if (entry.targetType !== 'user') return false;
        if (registeredUsers.length > 0 && !teamIds.has(entry.targetId) && !teamUsernames.has(tId)) {
          return false;
        }
      }

      return true;
    })
    .map((entry) => {
      const performedByMaster =
        (entry.performedBy ? masterIds.has(entry.performedBy) : false) ||
        (entry.performedByName || '').toLowerCase().includes('master');
      if (!performedByMaster) return entry;
      return {
        ...entry,
        performedBy: undefined,
        performedByName: 'Alteração de permissão'
      };
    });
};

const CAPABILITY_LABELS: Record<string, string> = {
  'tool:cnefe_search': 'Busca CNEFE de Endereços',
  'tool:measure': 'Ferramenta de Medição',
  'tool:print_a4': 'Impressão de Mapa em A4',
  'tool:layer_panel': 'Painel de Camadas',
  'tool:raio_x': 'Painel Raio-X Territorial',
  'tool:selected_features': 'Painel de Feições Selecionadas',
  'tool:feature_specs': 'Detalhes Técnicos da Feição',
  'tool:sources_footer': 'Rodapé de Fontes e Dados',
  'tool:search_active_layers_only': 'Buscar Apenas em Camadas Ativas',
  'tool:dissolve_features': 'Dissolver Feições Poligonais',
  'tool:multi_select': 'Multiseleção de Áreas no Mapa',
  'tool:search_by_type': 'Buscar por Categoria / Tipo',
  'tool:search_area_addresses': 'Buscar Endereços na Área',
  'tool:customize_useful_info': 'Personalizar Informações Úteis',
  'tool:basemap_selector': 'Seletor de Mapa Base',
  'tool:map_legend': 'Legenda de Camadas',
  'tool:export_data': 'Exportação Geral de Dados',
  'data:export:csv': 'Exportar Planilha (CSV)',
  'data:export:kml': 'Exportar Google Earth (KML)',
  'data:export:kmz': 'Exportar Google Earth Compactado (KMZ)',
  'data:export:geojson': 'Exportar GeoJSON',
  'data:export:shapefile': 'Exportar Shapefile (ZIP)',
  'data:export:geopackage': 'Exportar GeoPackage (GPKG)',
  'admin:panel:access': 'Acesso ao Painel de Controle',
  'admin:users:view': 'Visualizar Usuários e Equipe',
  'admin:users:create': 'Criar Novos Usuários',
  'admin:users:reset_password': 'Redefinir Senhas de Usuários',
  'admin:users:block': 'Bloquear / Desbloquear Usuários',
  'admin:users:delete': 'Excluir Usuários',
  'admin:users:promote_manager': 'Promover Usuário a Gerente',
  'admin:capabilities:manage': 'Gerenciar Catálogo e Exceções de Poderes',
  'admin:logs:view': 'Visualizar Trilha de Auditoria',
  'admin:logs:export': 'Exportar Trilha de Auditoria'
};

export const AdminActivitySection: React.FC<AdminActivitySectionProps> = ({
  logs,
  capabilityAuditLogs = [],
  registeredUsers = [],
  userSessions,
  isMaster,
  canExportLogs = true,
  onExportCSV,
  onExportCapabilityAuditCSV,
  onClearLogs
}) => {
  // Seletor de Modo: Dashboard por Usuário vs Atividades Gerais vs Trilha de Mudança de Poderes
  const [sectionMode, setSectionMode] = useState<'dashboard' | 'activity' | 'capability_audit'>('dashboard');

  // Estados do Dashboard por Usuário
  const [dashPeriod, setDashPeriod] = useState<'TODOS' | 'HOJE' | '7DIAS' | '30DIAS'>('TODOS');
  const [dashSearch, setDashSearch] = useState('');
  const [selectedUserKey, setSelectedUserKey] = useState<string | null>(null);

  // Estados de Filtro para Atividades Gerais
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('TODOS');
  const [userFilter, setUserFilter] = useState<string>('TODOS');
  const [periodFilter, setPeriodFilter] = useState<'TODOS' | 'HOJE' | '7DIAS' | '30DIAS'>('TODOS');
  const [visibleCount, setVisibleCount] = useState<number>(100);

  // Estados de Filtro para Trilha de Mudança de Poderes
  const [auditSearchTerm, setAuditSearchTerm] = useState('');
  const [auditTargetFilter, setAuditTargetFilter] = useState<'TODOS' | 'user' | 'base_role' | 'global'>('TODOS');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('TODOS');
  const [auditPeriodFilter, setAuditPeriodFilter] = useState<'TODOS' | 'HOJE' | '7DIAS' | '30DIAS'>('TODOS');

  const baseVisibleLogs = useMemo(
    () => filterVisibleActivityLogs(logs, isMaster, registeredUsers, userSessions),
    [logs, isMaster, registeredUsers, userSessions]
  );

  const baseVisibleAuditLogs = useMemo(
    () => filterVisibleCapabilityAuditLogs(capabilityAuditLogs, isMaster, registeredUsers, userSessions),
    [capabilityAuditLogs, isMaster, registeredUsers, userSessions]
  );

  const dashboardStats = useMemo(
    () => buildUserActivityAnalytics(baseVisibleLogs, registeredUsers, userSessions, dashPeriod),
    [baseVisibleLogs, registeredUsers, userSessions, dashPeriod]
  );

  const filteredDashboardUsers = useMemo(() => {
    const q = dashSearch.trim().toLowerCase();
    if (!q) return dashboardStats.userSummaries;
    return dashboardStats.userSummaries.filter(
      u =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [dashboardStats.userSummaries, dashSearch]);

  const selectedDashboardUser: UserActivitySummary | null = useMemo(() => {
    if (!selectedUserKey) return dashboardStats.topUser;
    return (
      dashboardStats.userSummaries.find(u => u.userKey === selectedUserKey) ||
      dashboardStats.topUser
    );
  }, [selectedUserKey, dashboardStats.userSummaries, dashboardStats.topUser]);

  const allUserOptions = useMemo(() => {
    const full = buildUserActivityAnalytics(baseVisibleLogs, registeredUsers, userSessions, 'TODOS');
    return full.userSummaries;
  }, [baseVisibleLogs, registeredUsers, userSessions]);

  // Filtragem dos logs de atividade geral
  const filteredLogs = useMemo(() => {
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;

    return baseVisibleLogs.filter(log => {
      // 1. Filtro de Categoria
      if (categoryFilter !== 'TODOS' && log.category !== categoryFilter) {
        return false;
      }

      // 2. Filtro de Usuário (aceita userKey canônico ou sessionId)
      if (userFilter !== 'TODOS') {
        const resolved = resolveLogUserIdentity(log, registeredUsers, userSessions);
        if (resolved.userKey !== userFilter && log.sessionId !== userFilter) {
          return false;
        }
      }

      // 3. Filtro de Período
      if (periodFilter !== 'TODOS') {
        const logTime = new Date(log.timestamp).getTime();
        if (isNaN(logTime)) return true;
        const diff = now - logTime;
        if (periodFilter === 'HOJE' && diff > oneDay) return false;
        if (periodFilter === '7DIAS' && diff > 7 * oneDay) return false;
        if (periodFilter === '30DIAS' && diff > 30 * oneDay) return false;
      }

      // 4. Filtro de Busca
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchAct = (log.action || '').toLowerCase().includes(term);
        const matchDet = (log.details || '').toLowerCase().includes(term);
        const matchUser = (log.sessionId || '').toLowerCase().includes(term);
        if (!matchAct && !matchDet && !matchUser) return false;
      }

      return true;
    });
  }, [baseVisibleLogs, categoryFilter, userFilter, periodFilter, searchTerm, registeredUsers, userSessions]);

  // Filtragem da Trilha de Mudança de Poderes
  const filteredCapabilityAudit = useMemo(() => {
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;

    return baseVisibleAuditLogs.filter(entry => {
      // 1. Filtro por tipo de alvo
      if (auditTargetFilter !== 'TODOS' && entry.targetType !== auditTargetFilter) {
        return false;
      }

      // 2. Filtro por ação
      if (auditActionFilter !== 'TODOS' && entry.action !== auditActionFilter) {
        return false;
      }

      // 3. Filtro de Período
      if (auditPeriodFilter !== 'TODOS') {
        const entryTime = new Date(entry.timestamp).getTime();
        if (isNaN(entryTime)) return true;
        const diff = now - entryTime;
        if (auditPeriodFilter === 'HOJE' && diff > oneDay) return false;
        if (auditPeriodFilter === '7DIAS' && diff > 7 * oneDay) return false;
        if (auditPeriodFilter === '30DIAS' && diff > 30 * oneDay) return false;
      }

      // 4. Filtro de Busca
      if (auditSearchTerm.trim()) {
        const term = auditSearchTerm.toLowerCase();
        const capLabel = (CAPABILITY_LABELS[entry.capabilityKey] || '').toLowerCase();
        const capKey = (entry.capabilityKey || '').toLowerCase();
        const target = (entry.targetName || entry.targetId || '').toLowerCase();
        const who = (entry.performedByName || '').toLowerCase();
        const reason = (entry.reason || '').toLowerCase();
        if (
          !capLabel.includes(term) &&
          !capKey.includes(term) &&
          !target.includes(term) &&
          !who.includes(term) &&
          !reason.includes(term)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [baseVisibleAuditLogs, auditTargetFilter, auditActionFilter, auditPeriodFilter, auditSearchTerm]);

  const renderCategoryBadge = (cat: string) => {
    return <Badge>{cat}</Badge>;
  };

  const renderAuditActionBadge = (action: CapabilityAuditAction) => {
    switch (action) {
      case 'grant_use':
        return (
          <Badge variant="accent" icon={CheckCircle2}>
            Conceder Uso
          </Badge>
        );
      case 'revoke_use':
        return (
          <Badge icon={Ban}>
            Revogar Uso
          </Badge>
        );
      case 'grant_delegate':
        return (
          <Badge variant="accent" icon={Crown}>
            Conceder Repasse
          </Badge>
        );
      case 'revoke_delegate':
        return (
          <Badge icon={AlertTriangle}>
            Revogar Repasse
          </Badge>
        );
      case 'set_deny':
        return (
          <Badge variant="destructive" icon={ShieldAlert}>
            Negado Expressamente
          </Badge>
        );
      case 'remove_override':
        return (
          <Badge icon={Sliders}>
            Remover Exceção
          </Badge>
        );
      default:
        return (
          <Badge>
            {action}
          </Badge>
        );
    }
  };

  const renderTargetBadge = (targetType: 'user' | 'base_role' | 'global', targetName?: string) => {
    switch (targetType) {
      case 'base_role':
        return (
          <Badge icon={ShieldCheck}>
            {targetName || 'Perfil Base'}
          </Badge>
        );
      case 'user':
        return (
          <Badge icon={Users}>
            {targetName || 'Usuário'}
          </Badge>
        );
      case 'global':
        return (
          <Badge icon={Globe}>
            Global
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Seletor de Modo Segmentado Estilo iOS */}
      <div className="w-full sm:w-auto">
        <SegmentedControl
          value={sectionMode}
          onChange={(val) => setSectionMode(val as 'dashboard' | 'activity' | 'capability_audit')}
          options={[
            {
              id: 'dashboard',
              label: 'Dashboard por Usuário',
              count: dashboardStats.activeUsersCount,
              icon: BarChart3
            },
            {
              id: 'activity',
              label: 'Atividades Gerais',
              count: baseVisibleLogs.length,
              icon: Activity
            },
            {
              id: 'capability_audit',
              label: 'Trilha de Poderes',
              count: baseVisibleAuditLogs.length,
              icon: ShieldCheck
            }
          ]}
        />
      </div>

      {sectionMode === 'dashboard' ? (
        <div className="space-y-4">
          {/* Controles do Dashboard: Período e Busca por Usuário */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] mr-1 shrink-0 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> Período:
              </span>
              {(['TODOS', 'HOJE', '7DIAS', '30DIAS'] as const).map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDashPeriod(p)}
                  className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                    dashPeriod === p
                      ? 'bg-[#007AFF] text-white'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6C6C70] dark:text-[#98989D] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                  }`}
                >
                  {p === 'TODOS' ? 'Todo histórico' : p === 'HOJE' ? 'Hoje' : p === '7DIAS' ? '7 dias' : '30 dias'}
                </button>
              ))}
            </div>

            <div className="w-full sm:w-64">
              <SearchField
                value={dashSearch}
                onChange={setDashSearch}
                onClear={() => setDashSearch('')}
                placeholder="Filtrar usuário..."
              />
            </div>
          </div>

          {/* KPIs Gerais */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <AdminCard className="p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6C6C70] dark:text-[#98989D]">
                <span>Total de Atividades</span>
                <Activity className="w-3.5 h-3.5 text-[#007AFF]" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {dashboardStats.totalActions.toLocaleString('pt-BR')}
              </div>
              <div className="text-[11px] text-[#8E8E93] mt-0.5">registros carregados</div>
            </AdminCard>

            <AdminCard className="p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6C6C70] dark:text-[#98989D]">
                <span>Usuários Ativos</span>
                <Users className="w-3.5 h-3.5 text-emerald-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {dashboardStats.activeUsersCount}
              </div>
              <div className="text-[11px] text-[#8E8E93] mt-0.5">no período selecionado</div>
            </AdminCard>

            <AdminCard className="p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6C6C70] dark:text-[#98989D]">
                <span>Média por Usuário</span>
                <TrendingUp className="w-3.5 h-3.5 text-indigo-500" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {dashboardStats.avgActionsPerUser.toLocaleString('pt-BR')}
              </div>
              <div className="text-[11px] text-[#8E8E93] mt-0.5">ações / usuário</div>
            </AdminCard>

            <AdminCard className="p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6C6C70] dark:text-[#98989D]">
                <span>Usuário Mais Ativo</span>
                <Award className="w-3.5 h-3.5 text-amber-500" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 truncate">
                {dashboardStats.topUser ? dashboardStats.topUser.displayName : '—'}
              </div>
              <div className="text-[11px] text-[#007AFF] font-semibold mt-0.5">
                {dashboardStats.topUser
                  ? `${dashboardStats.topUser.totalActions.toLocaleString('pt-BR')} ações`
                  : 'Sem dados'}
              </div>
            </AdminCard>
          </div>

          {/* Gráfico de Tendência (14 dias) + Distribuição por Categoria */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <AdminCard className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Volume Diário (últimos 14 dias)</h4>
                <span className="text-[11px] text-[#8E8E93]">ações/dia</span>
              </div>
              <div className="flex items-end gap-1.5 h-28 pt-2">
                {(() => {
                  const maxDay = Math.max(1, ...dashboardStats.dailySeries.map(d => d.count));
                  return dashboardStats.dailySeries.map(day => {
                    const pct = Math.max(4, Math.round((day.count / maxDay) * 100));
                    return (
                      <div key={day.dateKey} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${day.label}: ${day.count} ações`}>
                        <div className="w-full flex items-end justify-center h-20">
                          <div
                            className="w-full max-w-[18px] rounded-t-md bg-[#007AFF]/85 hover:bg-[#007AFF] transition-all"
                            style={{ height: `${day.count === 0 ? 3 : pct}%`, opacity: day.count === 0 ? 0.2 : 1 }}
                          />
                        </div>
                        <span className="text-[9px] text-[#8E8E93] font-mono truncate w-full text-center">
                          {day.label.slice(0, 2)}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </AdminCard>

            <AdminCard className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">Distribuição por Categoria</h4>
                <span className="text-[11px] text-[#8E8E93]">% do total</span>
              </div>
              {dashboardStats.categoryTotals.length === 0 ? (
                <p className="text-xs text-[#8E8E93] py-6 text-center">Nenhuma atividade registrada neste período.</p>
              ) : (
                <div className="space-y-2">
                  {dashboardStats.categoryTotals.map(c => (
                    <div key={c.category} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{c.category}</span>
                        <span className="font-mono text-[#6C6C70] dark:text-[#98989D]">
                          {c.count.toLocaleString('pt-BR')} ({c.pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                        <div className="h-full rounded-full bg-[#007AFF]" style={{ width: `${Math.max(2, c.pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AdminCard>
          </div>

          {/* Ranking de Usuários + Detalhamento do Usuário Selecionado */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Ranking */}
            <AdminCard className="lg:col-span-7 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Ranking de Uso por Usuário
                  </h4>
                  <p className="text-[11px] text-[#8E8E93]">
                    Clique em um usuário para ver detalhes e filtrar suas atividades
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#6C6C70] dark:text-[#98989D]">
                  {filteredDashboardUsers.length} usuários
                </span>
              </div>

              {filteredDashboardUsers.length === 0 ? (
                <p className="text-xs text-[#8E8E93] py-6 text-center">Nenhum usuário encontrado.</p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
                  {(() => {
                    const maxActions = Math.max(1, filteredDashboardUsers[0]?.totalActions || 1);
                    return filteredDashboardUsers.map((u, idx) => {
                      const isSel = selectedDashboardUser?.userKey === u.userKey;
                      const barPct = Math.max(4, Math.round((u.totalActions / maxActions) * 100));
                      const topCats = Object.entries(u.categories)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 3);

                      return (
                        <button
                          key={u.userKey}
                          type="button"
                          onClick={() => setSelectedUserKey(u.userKey)}
                          className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                            isSel
                              ? 'bg-[#007AFF]/[0.08] border-[#007AFF]/40 shadow-xs'
                              : 'bg-black/[0.02] dark:bg-white/[0.03] border-black/[0.06] dark:border-white/[0.08] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[10px] font-bold flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <StatusDot status={u.isOnline ? 'online' : 'offline'} />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {u.displayName}
                                </div>
                                <div className="text-[11px] text-[#8E8E93] truncate">
                                  {u.username} • {u.loginCount} acesso(s)
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-xs font-bold text-[#007AFF] tabular-nums">
                                {u.totalActions.toLocaleString('pt-BR')} ações
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#8E8E93]" />
                            </div>
                          </div>

                          <div className="mt-2 h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                            <div className="h-full rounded-full bg-[#007AFF]" style={{ width: `${barPct}%` }} />
                          </div>

                          {topCats.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {topCats.map(([cat, cnt]) => (
                                <span
                                  key={cat}
                                  className="px-1.5 py-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.08] text-[10px] font-medium text-slate-700 dark:text-slate-300"
                                >
                                  {cat}: {cnt}
                                </span>
                              ))}
                            </div>
                          )}
                        </button>
                      );
                    });
                  })()}
                </div>
              )}
            </AdminCard>

            {/* Detalhamento do Usuário Selecionado */}
            <AdminCard className="lg:col-span-5 p-4 space-y-3">
              {!selectedDashboardUser ? (
                <div className="py-12 text-center text-xs text-[#8E8E93]">
                  Selecione um usuário no ranking para ver o detalhamento.
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <StatusDot status={selectedDashboardUser.isOnline ? 'online' : 'offline'} />
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {selectedDashboardUser.displayName}
                        </h4>
                      </div>
                      <p className="text-[11px] text-[#8E8E93] mt-0.5">
                        {selectedDashboardUser.username} • {selectedDashboardUser.role}
                      </p>
                    </div>
                    <Badge variant="accent">
                      {selectedDashboardUser.totalActions.toLocaleString('pt-BR')} ações
                    </Badge>
                  </div>

                  {/* Mini gráfico dos últimos 14 dias do usuário */}
                  <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8E8E93]">
                      Frequência nos últimos 14 dias
                    </div>
                    <div className="flex items-end gap-1 h-14">
                      {(() => {
                        const maxU = Math.max(1, ...selectedDashboardUser.dailyCounts.map(d => d.count));
                        return selectedDashboardUser.dailyCounts.map(d => {
                          const h = Math.max(6, Math.round((d.count / maxU) * 100));
                          return (
                            <div
                              key={d.dateKey}
                              className="flex-1 rounded-t bg-[#007AFF]"
                              style={{ height: `${d.count === 0 ? 5 : h}%`, opacity: d.count === 0 ? 0.18 : 0.9 }}
                              title={`${d.label}: ${d.count} ações`}
                            />
                          );
                        });
                      })()}
                    </div>
                  </div>

                  {/* Breakdown por categoria */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8E8E93]">
                      O que mais faz no sistema
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.entries(selectedDashboardUser.categories)
                        .sort((a, b) => b[1] - a[1])
                        .map(([cat, count]) => (
                          <div
                            key={cat}
                            className="px-2.5 py-1.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-between text-[11px]"
                          >
                            <span className="font-semibold text-slate-700 dark:text-slate-200">{cat}</span>
                            <span className="font-mono font-bold text-[#007AFF]">{count}</span>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Últimas ações */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8E8E93]">
                      Atividades recentes
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                      {selectedDashboardUser.recentLogs.map(rl => (
                        <div
                          key={rl.id}
                          className="p-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.05] dark:border-white/[0.06] text-[11px]"
                        >
                          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {rl.action}
                          </div>
                          <div className="text-[10px] text-[#8E8E93] flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{rl.formattedDate}</span>
                            <span>• {rl.category}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setUserFilter(selectedDashboardUser.userKey);
                      setPeriodFilter(dashPeriod);
                      setVisibleCount(100);
                      setSectionMode('activity');
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#007AFF] hover:bg-[#007AFF]/90 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Ver todas as atividades de {selectedDashboardUser.displayName}
                  </button>
                </>
              )}
            </AdminCard>
          </div>
        </div>
      ) : sectionMode === 'activity' ? (
        <>
          {/* Barra de Ações e Contador (sem título repetido) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <span className="text-xs text-[#6C6C70] dark:text-[#98989D]">
              {filteredLogs.length} de {baseVisibleLogs.length} registros
            </span>

            <div className="flex items-center gap-2 ml-auto">
              {(isMaster || canExportLogs) && (
                <button
                  type="button"
                  onClick={() => onExportCSV(filteredLogs)}
                  disabled={filteredLogs.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#007AFF]/90 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
                  title="Exportar logs filtrados em arquivo CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </button>
              )}

              {isMaster && onClearLogs && (
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#FF3B30] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Limpar histórico de atividades"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Limpar</span>
                </button>
              )}
            </div>
          </div>

          {/* Barra de Filtros e Busca de Atividades */}
          <div className="space-y-3">
            <SearchField
              value={searchTerm}
              onChange={setSearchTerm}
              onClear={() => setSearchTerm('')}
              placeholder="Buscar por ação, detalhes ou usuário..."
            />

            {/* Linha de Controles: Usuário, Categoria e Período */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> Usuário:
                </span>
                <select
                  value={userFilter}
                  onChange={(e) => {
                    setUserFilter(e.target.value);
                    setVisibleCount(100);
                  }}
                  aria-label="Filtrar por usuário"
                  className="min-h-[32px] px-2.5 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none cursor-pointer max-w-[200px]"
                >
                  <option value="TODOS" className="bg-white dark:bg-[#1c1c1e]">Todos os usuários ({allUserOptions.length})</option>
                  {allUserOptions.map(u => (
                    <option key={u.userKey} value={u.userKey} className="bg-white dark:bg-[#1c1c1e]">
                      {u.displayName} ({u.totalActions})
                    </option>
                  ))}
                </select>
                {userFilter !== 'TODOS' && (
                  <button
                    type="button"
                    onClick={() => setUserFilter('TODOS')}
                    className="p-1 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/10 text-slate-500 cursor-pointer"
                    title="Limpar filtro de usuário"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="h-4 w-px bg-black/[0.08] dark:bg-white/[0.08] mx-1 hidden sm:block shrink-0" />

              <div className="flex items-center gap-1 overflow-x-auto pb-1 max-w-full">
                <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] mr-1 shrink-0 flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5" /> Categoria:
                </span>
                {['TODOS', 'ACESSO', 'ADMIN', 'BUSCA', 'FEICAO', 'EXPORTACAO', 'MEDICAO'].map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(cat);
                      setVisibleCount(100);
                    }}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                      categoryFilter === cat
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6C6C70] dark:text-[#98989D] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="h-4 w-px bg-black/[0.08] dark:bg-white/[0.08] mx-1 hidden sm:block shrink-0" />

              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] mr-1 shrink-0 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Período:
                </span>
                {(['TODOS', 'HOJE', '7DIAS', '30DIAS'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setPeriodFilter(p);
                      setVisibleCount(100);
                    }}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                      periodFilter === p
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6C6C70] dark:text-[#98989D] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {p === 'TODOS' ? 'Todos' : p === 'HOJE' ? 'Hoje' : p === '7DIAS' ? '7 dias' : '30 dias'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lista de Registros de Atividade Estilo Apple Inset Grouped */}
          <div className="space-y-2">
            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.08] text-[#6C6C70] dark:text-[#98989D] space-y-2">
                <Activity className="w-8 h-8 mx-auto text-[#8E8E93]" />
                <p className="text-xs font-semibold">Nenhum evento registrado com os filtros selecionados.</p>
              </div>
            ) : (
              <>
                {filteredLogs.slice(0, visibleCount).map(log => {
                  const userConf = userSessions[log.sessionId];
                  const identity = resolveLogUserIdentity(log, registeredUsers, userSessions);

                  return (
                    <div
                      key={log.id}
                      className="p-3.5 bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {log.action}
                          </span>
                          {renderCategoryBadge(log.category)}
                          {log.actorId && (
                            <Badge variant="neutral">
                              {userConf?.isAnonymous ? 'Visitante' : isMaster && log.userRole === 'master' ? 'Master' : log.userRole === 'manager' ? 'Gerente' : 'Conta'}
                            </Badge>
                          )}
                        </div>

                        <div className="text-xs text-[#6C6C70] dark:text-[#98989D] flex items-center gap-2 flex-wrap">
                          <span className="font-mono">{log.formattedDate}</span>
                          <span>• {identity.displayName}</span>
                          {log.details && (
                            <span className="truncate max-w-xs sm:max-w-md text-slate-700 dark:text-slate-300">
                              • {log.details}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {filteredLogs.length > visibleCount && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount(v => v + 100)}
                    className="w-full py-2.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-xs font-semibold text-[#007AFF] cursor-pointer transition-colors"
                  >
                    Mostrar mais ({Math.min(100, filteredLogs.length - visibleCount)} de {filteredLogs.length - visibleCount} restantes)
                  </button>
                )}
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Barra de Ações e Contador da Trilha (sem título repetido) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <span className="text-xs text-[#6C6C70] dark:text-[#98989D]">
              {filteredCapabilityAudit.length} de {baseVisibleAuditLogs.length} registros
            </span>

            <div className="flex items-center gap-2 ml-auto">
              {(isMaster || canExportLogs) && (
                <button
                  type="button"
                  onClick={() => {
                    if (onExportCapabilityAuditCSV) {
                      onExportCapabilityAuditCSV(filteredCapabilityAudit);
                    } else {
                      exportCapabilityAuditLogsToCSV(filteredCapabilityAudit);
                    }
                  }}
                  disabled={filteredCapabilityAudit.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#007AFF]/90 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
                  title="Exportar trilha de mudança de poderes em arquivo CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Barra de Busca e Filtros da Trilha de Poderes */}
          <div className="space-y-3">
            <SearchField
              value={auditSearchTerm}
              onChange={setAuditSearchTerm}
              onClear={() => setAuditSearchTerm('')}
              placeholder="Buscar por poder, usuário, perfil ou justificativa..."
            />

            {/* Linha de Filtros: Alvo, Ação e Período */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {/* Alvo */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 max-w-full">
                <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] mr-1 shrink-0 flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5" /> Alvo:
                </span>
                {[
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'base_role', label: 'Perfis Base' },
                  { id: 'user', label: 'Usuários' },
                  { id: 'global', label: 'Global' }
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAuditTargetFilter(item.id as any)}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                      auditTargetFilter === item.id
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6C6C70] dark:text-[#98989D] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="h-4 w-px bg-black/[0.08] dark:bg-white/[0.08] mx-1 hidden sm:block shrink-0" />

              {/* Ação */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 max-w-full">
                <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] mr-1 shrink-0 flex items-center gap-1">
                  <Key className="w-3.5 h-3.5" /> Ação:
                </span>
                {[
                  { id: 'TODOS', label: 'Todas' },
                  { id: 'grant_use', label: 'Uso (+)' },
                  { id: 'revoke_use', label: 'Uso (-)' },
                  { id: 'grant_delegate', label: 'Repasse (+)' },
                  { id: 'revoke_delegate', label: 'Repasse (-)' },
                  { id: 'set_deny', label: 'Negado' },
                  { id: 'remove_override', label: 'Padrão' }
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAuditActionFilter(item.id)}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                      auditActionFilter === item.id
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6C6C70] dark:text-[#98989D] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="h-4 w-px bg-black/[0.08] dark:bg-white/[0.08] mx-1 hidden sm:block shrink-0" />

              {/* Período */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                <span className="text-xs font-semibold text-[#6C6C70] dark:text-[#98989D] mr-1 shrink-0 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Período:
                </span>
                {(['TODOS', 'HOJE', '7DIAS', '30DIAS'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setAuditPeriodFilter(p)}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                      auditPeriodFilter === p
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6C6C70] dark:text-[#98989D] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {p === 'TODOS' ? 'Todos' : p === 'HOJE' ? 'Hoje' : p === '7DIAS' ? '7 dias' : '30 dias'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lista de Registros da Trilha de Poderes Estilo Apple */}
          <div className="space-y-2.5">
            {filteredCapabilityAudit.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.08] text-[#6C6C70] dark:text-[#98989D] space-y-2">
                <ShieldCheck className="w-8 h-8 mx-auto text-[#8E8E93]" />
                <p className="text-xs font-semibold">Nenhuma alteração de poderes registrada com os filtros selecionados.</p>
              </div>
            ) : (
              filteredCapabilityAudit.map(entry => {
                const readableCapability = CAPABILITY_LABELS[entry.capabilityKey] || entry.capabilityKey;

                return (
                  <div
                    key={entry.id}
                    className="p-3.5 bg-white dark:bg-[#1C1C1E] rounded-2xl border border-black/[0.08] dark:border-white/[0.08] text-xs space-y-2 transition-all"
                  >
                    {/* Linha Superior: Ação, Alvo e Data */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {renderAuditActionBadge(entry.action)}
                        {renderTargetBadge(entry.targetType, entry.targetName)}
                      </div>

                      <div className="text-xs text-[#6C6C70] dark:text-[#98989D] font-mono">
                        {entry.formattedDate || new Date(entry.timestamp).toLocaleString('pt-BR')}
                      </div>
                    </div>

                    {/* Linha Principal: Poder afetado e Autor */}
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 pt-0.5">
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-white text-xs sm:text-sm flex items-center gap-2">
                          <span>{readableCapability}</span>
                          <span className="font-mono text-xs text-[#6C6C70] dark:text-[#98989D] font-normal">
                            ({entry.capabilityKey})
                          </span>
                        </div>
                        <div className="text-xs text-[#6C6C70] dark:text-[#98989D]">
                          {entry.performedByName && entry.performedByName !== 'Alteração de permissão' ? (
                            <>
                              Operação executada por:{' '}
                              <strong className="text-slate-900 dark:text-white font-semibold">
                                {entry.performedByName}
                              </strong>
                            </>
                          ) : (
                            <span>Alteração de permissão</span>
                          )}
                        </div>
                      </div>

                      {/* Estado: Antes -> Depois */}
                      {(entry.beforeState || entry.afterState) && (
                        <div className="flex items-center gap-1.5 text-xs font-mono text-[#6C6C70] dark:text-[#98989D] bg-black/[0.03] dark:bg-white/[0.04] px-2.5 py-1 rounded-lg border border-black/[0.06] dark:border-white/[0.08]">
                          <span>
                            {entry.beforeState
                              ? (entry.beforeState.can_use !== undefined ? `Uso:${entry.beforeState.can_use ? 'Sim' : 'Não'}` : '') +
                                (entry.beforeState.can_grant !== undefined ? ` Repasse:${entry.beforeState.can_grant ? 'Sim' : 'Não'}` : '')
                              : 'Sem anterior'}
                          </span>
                          <span className="text-[#8E8E93] font-semibold">&rarr;</span>
                          <span className="text-[#007AFF] dark:text-[#0A84FF] font-semibold">
                            {entry.afterState
                              ? (entry.afterState.can_use !== undefined ? `Uso:${entry.afterState.can_use ? 'Sim' : 'Não'}` : '') +
                                (entry.afterState.can_grant !== undefined ? ` Repasse:${entry.afterState.can_grant ? 'Sim' : 'Não'}` : '') +
                                (entry.afterState.is_denied ? ' [Negado]' : '')
                              : 'Padrão'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Justificativa / Motivo */}
                    {entry.reason && (
                      <div className="pt-1.5 border-t border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6C6C70] dark:text-[#98989D] flex items-start gap-1.5">
                        <span className="italic">Motivo:</span>
                        <span>{entry.reason}</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
};
