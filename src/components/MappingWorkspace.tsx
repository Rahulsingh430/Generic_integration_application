import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Loader2,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AiMapperError,
  fetchAiServerStatus,
  runLiveGeminiAutoMap,
  runLocalHeuristicAutoMap,
  type AiServerStatus,
  type AutoMapEngineMode,
} from '../services/aiMapper';
import type {
  IntegrationProject,
  MappingRule,
  MappingStatus,
  RiskAlert,
  RiskSeverity,
  SchemaFieldType,
  TransformationType,
} from '../types/integration';
import { analyzeIntegrationRisks } from '../utils/riskAnalyzer';
import { AddMappingModal } from './AddMappingModal';
import { AiEngineModal } from './AiEngineModal';
import {
  getConfidenceBadgeClasses,
  MappingInspectorDrawer,
} from './MappingInspectorDrawer';
import type { WorkbenchSection } from './TopNav';

interface MappingWorkspaceProps {
  project: IntegrationProject;
  sourceSpecText: string;
  onUpdateProject: (patch: Partial<IntegrationProject>) => void;
  onNavigateSection: (section: WorkbenchSection) => void;
}

const TRANSFORM_BADGE: Record<
  TransformationType,
  { label: string; classes: string }
> = {
  direct: {
    label: 'Direct',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  formula: {
    label: 'Formula',
    classes: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  lookup: {
    label: 'Lookup',
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  default: {
    label: 'Default',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const DATA_TYPE_BADGE: Record<SchemaFieldType, string> = {
  string: 'bg-slate-100 text-slate-700 border-slate-200',
  decimal: 'bg-blue-50 text-blue-700 border-blue-200',
  boolean: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  date: 'bg-amber-50 text-amber-800 border-amber-200',
  object: 'bg-slate-100 text-slate-700 border-slate-200',
  array: 'bg-slate-100 text-slate-700 border-slate-200',
};

const STATUS_META: Record<
  MappingStatus,
  { label: string; textClass: string; Icon: typeof CheckCircle2 }
> = {
  approved: {
    label: 'Approved',
    textClass: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  needs_review: {
    label: 'Needs review',
    textClass: 'text-amber-700',
    Icon: Clock,
  },
  conflict: {
    label: 'Conflict',
    textClass: 'text-red-700',
    Icon: AlertCircle,
  },
};

const RISK_SEVERITY_META: Record<
  RiskSeverity,
  { label: string; badgeClass: string; textClass: string; Icon: typeof AlertCircle }
> = {
  high: {
    label: 'High',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    textClass: 'text-red-700',
    Icon: AlertCircle,
  },
  medium: {
    label: 'Medium',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    textClass: 'text-amber-700',
    Icon: AlertTriangle,
  },
  low: {
    label: 'Low',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    textClass: 'text-slate-600',
    Icon: Info,
  },
};

export function MappingWorkspace({
  project,
  sourceSpecText,
  onUpdateProject,
  onNavigateSection,
}: MappingWorkspaceProps) {
  const [sourceQuery, setSourceQuery] = useState('');
  const [targetQuery, setTargetQuery] = useState('');
  const [targetStateFilter, setTargetStateFilter] = useState<
    'all' | 'mapped' | 'missing_required' | 'unmapped_optional'
  >('all');
  const [selectedSourceFilter, setSelectedSourceFilter] = useState<string | null>(
    null
  );
  const [highlightedTargetPath, setHighlightedTargetPath] = useState<
    string | null
  >(null);
  const [tableStatusFilter, setTableStatusFilter] = useState<
    MappingStatus | 'all'
  >('all');
  const [tableSearchQuery, setTableSearchQuery] = useState('');
  const [inspectedRuleId, setInspectedRuleId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalPresetTarget, setAddModalPresetTarget] = useState<
    string | undefined
  >(undefined);
  const [addModalPresetSource, setAddModalPresetSource] = useState<
    string | undefined
  >(undefined);

  // AI Auto-Map & Risk Analyzer State
  const [serverStatus, setServerStatus] = useState<AiServerStatus>({
    configured: false,
    model: 'gemini-4-hydrogen',
  });
  const [engineMode, setEngineMode] = useState<AutoMapEngineMode>('auto');
  const [engineModalOpen, setEngineModalOpen] = useState(false);
  const [isAutoMapping, setIsAutoMapping] = useState(false);
  const [autoMapNotice, setAutoMapNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    offerFallback?: boolean;
  } | null>(null);
  const [risksExpanded, setRisksExpanded] = useState(true);

  useEffect(() => {
    fetchAiServerStatus().then(setServerStatus);
  }, []);

  useEffect(() => {
    setSelectedSourceFilter(null);
    setHighlightedTargetPath(null);
    setInspectedRuleId(null);
    setAutoMapNotice(null);
    setSourceQuery('');
    setTargetQuery('');
    setTableSearchQuery('');
    setTableStatusFilter('all');
  }, [project.id]);

  const liveRisks = useMemo(
    () => analyzeIntegrationRisks(project, project.risks),
    [project]
  );

  const riskCounts = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const r of liveRisks) {
      if (r.severity === 'high') high++;
      else if (r.severity === 'medium') medium++;
      else low++;
    }
    return { high, medium, low };
  }, [liveRisks]);

  const mappingByTarget = useMemo(() => {
    const map = new Map<string, MappingRule>();
    for (const rule of project.mappings) {
      map.set(rule.targetPath, rule);
    }
    return map;
  }, [project.mappings]);

  const mappingCountBySource = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rule of project.mappings) {
      for (const src of rule.sourcePaths) {
        counts.set(src, (counts.get(src) ?? 0) + 1);
      }
    }
    return counts;
  }, [project.mappings]);

  const filteredSourceFields = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    return project.sourceSchema.filter((field) => {
      if (!q) return true;
      return (
        field.path.toLowerCase().includes(q) ||
        field.sampleValue.toLowerCase().includes(q) ||
        field.type.toLowerCase().includes(q)
      );
    });
  }, [project.sourceSchema, sourceQuery]);

  const filteredTargetFields = useMemo(() => {
    const q = targetQuery.trim().toLowerCase();
    return project.targetSchema.filter((field) => {
      const isMapped = mappingByTarget.has(field.path);
      if (targetStateFilter === 'mapped' && !isMapped) return false;
      if (
        targetStateFilter === 'missing_required' &&
        (isMapped || !field.required)
      ) {
        return false;
      }
      if (
        targetStateFilter === 'unmapped_optional' &&
        (isMapped || field.required)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        field.path.toLowerCase().includes(q) ||
        field.sampleValue.toLowerCase().includes(q) ||
        field.type.toLowerCase().includes(q)
      );
    });
  }, [project.targetSchema, targetQuery, targetStateFilter, mappingByTarget]);

  const bridgeCards = useMemo(() => {
    if (!selectedSourceFilter) return project.mappings;
    return project.mappings.filter((rule) =>
      rule.sourcePaths.includes(selectedSourceFilter)
    );
  }, [project.mappings, selectedSourceFilter]);

  const filteredTableMappings = useMemo(() => {
    const q = tableSearchQuery.trim().toLowerCase();
    return project.mappings.filter((rule) => {
      if (tableStatusFilter !== 'all' && rule.status !== tableStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        rule.targetPath.toLowerCase().includes(q) ||
        rule.sourcePaths.some((p) => p.toLowerCase().includes(q)) ||
        rule.transformationLogic.toLowerCase().includes(q) ||
        rule.reasoning.toLowerCase().includes(q)
      );
    });
  }, [project.mappings, tableStatusFilter, tableSearchQuery]);

  const inspectedRule = useMemo(
    () => project.mappings.find((m) => m.id === inspectedRuleId) ?? null,
    [project.mappings, inspectedRuleId]
  );

  const missingRequiredCount = project.targetSchema.filter(
    (f) => f.required && !mappingByTarget.has(f.path)
  ).length;
  const mappedTargetCount = project.targetSchema.filter((f) =>
    mappingByTarget.has(f.path)
  ).length;

  const handleUpdateRule = (ruleId: string, patch: Partial<MappingRule>) => {
    onUpdateProject({
      mappings: project.mappings.map((rule) =>
        rule.id === ruleId ? { ...rule, ...patch } : rule
      ),
    });
  };

  const handleDeleteRule = (ruleId: string) => {
    onUpdateProject({
      mappings: project.mappings.filter((rule) => rule.id !== ruleId),
    });
  };

  const handleCreateRule = (newRule: MappingRule) => {
    onUpdateProject({
      mappings: [newRule, ...project.mappings],
    });
    setInspectedRuleId(newRule.id);
  };

  const openAddModal = (opts?: { targetPath?: string; sourcePath?: string }) => {
    setAddModalPresetTarget(opts?.targetPath);
    setAddModalPresetSource(opts?.sourcePath);
    setAddModalOpen(true);
  };

  const executeHeuristicMap = () => {
    const result = runLocalHeuristicAutoMap(project);
    onUpdateProject({
      mappings: result.mappings,
      risks: result.risks,
    });
    setSelectedSourceFilter(null);
    setHighlightedTargetPath(null);
    setAutoMapNotice({
      type: 'success',
      message: `Generated ${result.mappings.length} mappings and ${result.risks.length} risk checks using ${result.modelLabel}.`,
    });
  };

  const handleRunAiAutoMap = async () => {
    if (project.sourceSchema.length === 0 || project.targetSchema.length === 0) {
      return;
    }

    const useHeuristicDirectly =
      engineMode === 'heuristic' ||
      (engineMode === 'auto' && !serverStatus.configured);

    if (useHeuristicDirectly) {
      executeHeuristicMap();
      return;
    }

    setIsAutoMapping(true);
    setAutoMapNotice(null);
    try {
      const result = await runLiveGeminiAutoMap(project);
      onUpdateProject({
        mappings: result.mappings,
        risks: result.risks,
      });
      setSelectedSourceFilter(null);
      setHighlightedTargetPath(null);
      setAutoMapNotice({
        type: 'success',
        message: `Generated ${result.mappings.length} mappings and ${result.risks.length} risk checks using Gemini (${result.modelLabel}).`,
      });
    } catch (err) {
      const isNoKey =
        err instanceof AiMapperError && err.code === 'NO_API_KEY';
      setAutoMapNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to complete AI Auto-Map.',
        offerFallback: isNoKey || err instanceof AiMapperError,
      });
    } finally {
      setIsAutoMapping(false);
    }
  };

  const handleRiskAlertClick = (risk: RiskAlert) => {
    setHighlightedTargetPath(risk.fieldPath);
    setTargetStateFilter('all');
    const existingRule = mappingByTarget.get(risk.fieldPath);
    if (existingRule) {
      setInspectedRuleId(existingRule.id);
    } else {
      openAddModal({ targetPath: risk.fieldPath });
    }
  };

  const hasEmptySchemas =
    project.sourceSchema.length === 0 || project.targetSchema.length === 0;

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{project.sourceSystemName}</span>
            <span aria-hidden="true">-&gt;</span>
            <span>{project.targetSystemName}</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900">
            2. Mapping Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Run AI Auto-Map, review detected schema risks, inspect expressions live, and approve field rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="mr-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <div>
              <span className="text-slate-500">Targets mapped: </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {mappedTargetCount}/{project.targetSchema.length}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Missing required: </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  missingRequiredCount > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {missingRequiredCount}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEngineModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Settings2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>
              {engineMode === 'heuristic'
                ? 'Engine: Heuristic'
                : engineMode === 'gemini'
                  ? 'Engine: Gemini'
                  : serverStatus.configured
                    ? 'Engine: Gemini Auto'
                    : 'Engine: Offline Auto'}
            </span>
          </button>

          <button
            type="button"
            disabled={hasEmptySchemas || isAutoMapping}
            onClick={handleRunAiAutoMap}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white transition-colors duration-150 hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
          >
            {isAutoMapping ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
            )}
            {isAutoMapping ? 'Mapping...' : 'Run AI Auto-Map'}
          </button>

          <button
            type="button"
            disabled={hasEmptySchemas}
            onClick={() => openAddModal()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white transition-colors duration-150 hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            Add Mapping Rule
          </button>
        </div>
      </div>

      {autoMapNotice && (
        <div
          role="status"
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            autoMapNotice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {autoMapNotice.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0" />
            )}
            <span>{autoMapNotice.message}</span>
          </div>
          <div className="flex items-center gap-3">
            {autoMapNotice.offerFallback && (
              <button
                type="button"
                onClick={executeHeuristicMap}
                className="rounded-md border border-slate-300 bg-white px-3 py-1 font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Run Local Heuristic Fallback
              </button>
            )}
            <button
              type="button"
              onClick={() => setAutoMapNotice(null)}
              aria-label="Dismiss notification"
              className="text-slate-500 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {hasEmptySchemas ? (
        <section className="mt-8 rounded-lg border border-slate-200 bg-white px-6 py-14 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
            Schemas Required to Build Mapping Bridge
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            This project does not have both Source and Target schema fields parsed yet. Open Knowledge Ingestion to upload or paste API specifications.
          </p>
          <button
            type="button"
            onClick={() => onNavigateSection('ingest')}
            className="mt-6 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            Go to 1. Ingest Knowledge
          </button>
        </section>
      ) : (
        <div className="mt-6 space-y-6">
          <section
            aria-label="Integration Risks and Blockers"
            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
          >
            <button
              type="button"
              onClick={() => setRisksExpanded((prev) => !prev)}
              aria-expanded={risksExpanded}
              className="flex w-full flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50"
            >
              <div className="flex flex-wrap items-center gap-3">
                <ShieldAlert
                  className={`h-4 w-4 shrink-0 ${
                    riskCounts.high > 0
                      ? 'text-red-600'
                      : riskCounts.medium > 0
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                  }`}
                />
                <span className="font-display text-sm font-semibold text-slate-900">
                  Integration Risks &amp; Blockers
                </span>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-0.5 font-mono font-medium text-red-700 tabular-nums">
                    {riskCounts.high} High
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono font-medium text-amber-800 tabular-nums">
                    {riskCounts.medium} Medium
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono font-medium text-slate-700 tabular-nums">
                    {riskCounts.low} Low
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-medium text-slate-600 shrink-0">
                <span>
                  {risksExpanded ? 'Hide alerts' : 'Show alerts'}
                </span>
                {risksExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </div>
            </button>

            {risksExpanded && (
              <div className="border-t border-slate-200">
                {liveRisks.length === 0 ? (
                  <div className="flex items-center gap-2 px-5 py-4 text-xs text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      All mandatory target fields are mapped and approved with zero type or enum conflicts.
                    </span>
                  </div>
                ) : (
                  <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
                    {liveRisks.map((risk) => {
                      const meta = RISK_SEVERITY_META[risk.severity];
                      const Icon = meta.Icon;
                      const isHighlighted =
                        highlightedTargetPath === risk.fieldPath;
                      return (
                        <li key={risk.id}>
                          <button
                            type="button"
                            onClick={() => handleRiskAlertClick(risk)}
                            className={`flex w-full items-start justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-slate-50 ${
                              isHighlighted ? 'bg-blue-50/60' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-medium ${meta.badgeClass}`}
                                >
                                  <Icon className="h-3 w-3 shrink-0" />
                                  {meta.label}
                                </span>
                                <span className="text-slate-500">
                                  {risk.category.replace('_', ' ')}
                                </span>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="font-mono font-medium text-slate-900">
                                  {risk.fieldPath}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-700">
                                {risk.message}
                              </p>
                            </div>
                            <span className="mt-0.5 text-xs font-medium text-blue-600 whitespace-nowrap shrink-0">
                              {mappingByTarget.has(risk.fieldPath)
                                ? 'Inspect rule'
                                : 'Map field'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>

          <section aria-label="3-Column Visual Schema Bridge">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
              <div className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-4">
                <div className="border-b border-slate-200 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Source Schema
                    </h2>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {filteredSourceFields.length} fields
                    </span>
                  </div>
                  <div className="relative mt-2.5">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={sourceQuery}
                      onChange={(e) => setSourceQuery(e.target.value)}
                      placeholder="Search source fields..."
                      aria-label="Search source schema"
                      className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <ul className="max-h-[460px] flex-1 divide-y divide-slate-100 overflow-y-auto">
                  {filteredSourceFields.length === 0 ? (
                    <li className="px-4 py-8 text-center text-xs text-slate-500">
                      No matching source fields.
                    </li>
                  ) : (
                    filteredSourceFields.map((field) => {
                      const mappedCount =
                        mappingCountBySource.get(field.path) ?? 0;
                      const isSelected = selectedSourceFilter === field.path;
                      return (
                        <li key={field.id}>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedSourceFilter(
                                isSelected ? null : field.path
                              )
                            }
                            className={`flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors duration-150 ${
                              isSelected
                                ? 'bg-blue-50/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-xs font-medium text-slate-900">
                                {field.path}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[11px] shrink-0 ${DATA_TYPE_BADGE[field.type]}`}
                              >
                                {field.type}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span className="truncate font-mono">
                                {field.sampleValue || '—'}
                              </span>
                              <span className="shrink-0 font-medium text-slate-600 tabular-nums">
                                {mappedCount > 0
                                  ? `${mappedCount} rule${mappedCount > 1 ? 's' : ''}`
                                  : 'Unmapped'}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>

              <div className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-4">
                <div className="border-b border-slate-200 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Transformation Bridge
                    </h2>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {bridgeCards.length} rules
                    </span>
                  </div>
                  <div className="mt-2.5 flex min-h-8 items-center justify-between gap-2 text-xs text-slate-500">
                    {selectedSourceFilter ? (
                      <>
                        <span className="truncate">
                          Filtered by{' '}
                          <span className="font-mono font-medium text-slate-800">
                            {selectedSourceFilter}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedSourceFilter(null)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 shrink-0"
                        >
                          <X className="h-3 w-3" />
                          Clear
                        </button>
                      </>
                    ) : (
                      <span>Click any card to inspect or test logic live</span>
                    )}
                  </div>
                </div>

                <div className="max-h-[460px] flex-1 space-y-2.5 overflow-y-auto p-3.5 bg-slate-50/70">
                  {bridgeCards.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
                      <p className="text-xs text-slate-500">
                        {selectedSourceFilter
                          ? `No mapping rules reference ${selectedSourceFilter} yet.`
                          : 'No mapping rules defined yet. Click Run AI Auto-Map above or add a rule manually.'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          openAddModal({
                            sourcePath: selectedSourceFilter ?? undefined,
                          })
                        }
                        className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Create mapping rule
                      </button>
                    </div>
                  ) : (
                    bridgeCards.map((rule) => {
                      const conf = getConfidenceBadgeClasses(rule.confidence);
                      const tx = TRANSFORM_BADGE[rule.transformationType];
                      const statusInfo = STATUS_META[rule.status];
                      const StatusIcon = statusInfo.Icon;
                      const isInspected =
                        inspectedRuleId === rule.id ||
                        highlightedTargetPath === rule.targetPath;
                      return (
                        <button
                          key={rule.id}
                          type="button"
                          onClick={() => setInspectedRuleId(rule.id)}
                          className={`w-full rounded-lg border bg-white p-3 text-left transition-colors duration-150 ${
                            isInspected
                              ? 'border-blue-600 ring-1 ring-blue-600'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${tx.classes}`}
                            >
                              {tx.label}
                            </span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-medium ${statusInfo.textClass}`}
                              >
                                <StatusIcon className="h-3 w-3 shrink-0" />
                                {statusInfo.label}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${conf.bg} ${conf.text} ${conf.border}`}
                              >
                                {conf.label}
                              </span>
                            </div>
                          </div>

                          <div className="mt-2.5 space-y-1">
                            {rule.sourcePaths.map((src) => (
                              <div
                                key={src}
                                className="truncate font-mono text-xs text-slate-600"
                              >
                                {src}
                              </div>
                            ))}
                            <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900">
                              <ArrowRight className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                              <span className="truncate">{rule.targetPath}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-4">
                <div className="border-b border-slate-200 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Target Schema
                    </h2>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {filteredTargetFields.length} fields
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={targetQuery}
                        onChange={(e) => setTargetQuery(e.target.value)}
                        placeholder="Search target fields..."
                        aria-label="Search target schema"
                        className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <select
                      aria-label="Filter target coverage"
                      value={targetStateFilter}
                      onChange={(e) =>
                        setTargetStateFilter(
                          e.target.value as typeof targetStateFilter
                        )
                      }
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="all">All</option>
                      <option value="mapped">Mapped</option>
                      <option value="missing_required">Missing req</option>
                      <option value="unmapped_optional">Optional</option>
                    </select>
                  </div>
                </div>

                <ul className="max-h-[460px] flex-1 divide-y divide-slate-100 overflow-y-auto">
                  {filteredTargetFields.length === 0 ? (
                    <li className="px-4 py-8 text-center text-xs text-slate-500">
                      No matching target fields.
                    </li>
                  ) : (
                    filteredTargetFields.map((field) => {
                      const mappedRule = mappingByTarget.get(field.path);
                      const isMissingRequired = !mappedRule && field.required;
                      const isHighlighted =
                        highlightedTargetPath === field.path;
                      return (
                        <li
                          key={field.id}
                          className={`flex items-center justify-between gap-3 px-4 py-3 ${
                            isHighlighted
                              ? 'bg-blue-50/70'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {mappedRule ? (
                                <CheckCircle2
                                  aria-label="Mapped"
                                  className="h-3.5 w-3.5 text-emerald-600 shrink-0"
                                />
                              ) : isMissingRequired ? (
                                <span
                                  aria-label="Missing required field"
                                  className="inline-flex items-center gap-0.5 text-xs font-bold text-red-600 shrink-0"
                                >
                                  <AlertCircle className="h-3.5 w-3.5" />*
                                </span>
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300 shrink-0"
                                />
                              )}
                              <span className="truncate font-mono text-xs font-medium text-slate-900">
                                {field.path}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono">{field.type}</span>
                              <span aria-hidden="true">·</span>
                              {mappedRule ? (
                                <span className="text-emerald-700">Mapped</span>
                              ) : isMissingRequired ? (
                                <span className="font-medium text-red-700">
                                  Missing required
                                </span>
                              ) : (
                                <span>Unmapped optional</span>
                              )}
                            </div>
                          </div>

                          {mappedRule ? (
                            <button
                              type="button"
                              onClick={() => setInspectedRuleId(mappedRule.id)}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                            >
                              Inspect
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                openAddModal({ targetPath: field.path })
                              }
                              className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0"
                            >
                              Map field
                            </button>
                          )}
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Mapping Specification Table
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Click any row to open the Rule Inspector, test expressions live, or approve changes.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={tableSearchQuery}
                    onChange={(e) => setTableSearchQuery(e.target.value)}
                    placeholder="Filter rules or logic..."
                    aria-label="Filter mapping specification table"
                    className="h-9 w-60 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Filter mappings by status"
                  className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'needs_review', label: 'Needs Review' },
                      { id: 'conflict', label: 'Conflicts' },
                      { id: 'approved', label: 'Approved' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setTableStatusFilter(option.id)}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        tableStatusFilter === option.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredTableMappings.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                No mapping rules match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="px-5 py-2.5">Source -&gt; Target</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Transformation Expression</th>
                      <th className="px-4 py-2.5 text-right">Confidence</th>
                      <th className="px-5 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTableMappings.map((rule) => {
                      const conf = getConfidenceBadgeClasses(rule.confidence);
                      const tx = TRANSFORM_BADGE[rule.transformationType];
                      const statusInfo = STATUS_META[rule.status];
                      const StatusIcon = statusInfo.Icon;
                      return (
                        <tr
                          key={rule.id}
                          onClick={() => setInspectedRuleId(rule.id)}
                          className="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                        >
                          <td className="px-5 py-3.5 align-top">
                            <div className="flex flex-col gap-0.5">
                              {rule.sourcePaths.map((src) => (
                                <span
                                  key={src}
                                  className="font-mono text-xs text-slate-600"
                                >
                                  {src}
                                </span>
                              ))}
                              <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900">
                                <ArrowRight className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                                <span>{rule.targetPath}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-top whitespace-nowrap">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-xs font-medium ${tx.classes}`}
                            >
                              {tx.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 align-top max-w-md">
                            <code className="block truncate rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-800">
                              {rule.transformationLogic}
                            </code>
                            <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                              {rule.reasoning}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${conf.bg} ${conf.text} ${conf.border}`}
                            >
                              {conf.label}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusInfo.textClass}`}
                            >
                              <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                              {statusInfo.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <MappingInspectorDrawer
        rule={inspectedRule}
        project={project}
        sourceSpecText={sourceSpecText}
        onClose={() => setInspectedRuleId(null)}
        onUpdateRule={handleUpdateRule}
        onDeleteRule={handleDeleteRule}
      />

      <AddMappingModal
        open={addModalOpen}
        sourceSchema={project.sourceSchema}
        targetSchema={project.targetSchema}
        initialTargetPath={addModalPresetTarget}
        initialSourcePath={addModalPresetSource}
        onClose={() => setAddModalOpen(false)}
        onCreateRule={handleCreateRule}
      />

      <AiEngineModal
        open={engineModalOpen}
        serverStatus={serverStatus}
        engineMode={engineMode}
        onSelectEngineMode={setEngineMode}
        onClose={() => setEngineModalOpen(false)}
      />
    </main>
  );
}
