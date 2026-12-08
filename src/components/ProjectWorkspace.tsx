import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Info,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from 'lucide-react';
import type {
  IntegrationProject,
  MappingRule,
  MappingStatus,
  RiskAlert,
  RiskSeverity,
  SchemaField,
} from '../types/integration';
import { analyzeIntegrationRisks } from '../utils/riskAnalyzer';
import { parseCsvRows } from '../utils/schemaParser';
import type { WorkbenchSection } from './TopNav';

interface ProjectWorkspaceProps {
  project: IntegrationProject;
  activeSection: Exclude<WorkbenchSection, 'ingest' | 'workspace' | 'export'>;
  onSelectSection: (section: WorkbenchSection) => void;
  onSwitchToPreset: (projectId: string) => void;
}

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

const RISK_META: Record<
  RiskSeverity,
  { label: string; textClass: string; Icon: typeof AlertTriangle }
> = {
  high: {
    label: 'High risk',
    textClass: 'text-red-700',
    Icon: AlertCircle,
  },
  medium: {
    label: 'Medium risk',
    textClass: 'text-amber-700',
    Icon: AlertTriangle,
  },
  low: {
    label: 'Low risk',
    textClass: 'text-slate-600',
    Icon: Info,
  },
};

function SchemaTable({
  title,
  systemLabel,
  fields,
}: {
  title: string;
  systemLabel: string;
  fields: SchemaField[];
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{systemLabel}</p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {fields.length} fields
        </span>
      </div>

      {fields.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500">
          No schema fields defined yet. Open 1. Ingest Knowledge to parse a JSON, OpenAPI, YAML, or CSV spec.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-5 py-2.5">Field path</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Required</th>
                <th className="px-5 py-2.5">Sample value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fields.map((field) => (
                <tr
                  key={field.id}
                  className="transition-colors duration-150 hover:bg-slate-50"
                >
                  <td className="px-5 py-3 align-top">
                    <div className="font-mono text-xs font-medium text-slate-900">
                      {field.path}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {field.description}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top font-mono text-xs text-slate-600 whitespace-nowrap">
                    {field.type}
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-slate-700 whitespace-nowrap">
                    {field.required ? 'Required' : 'Optional'}
                  </td>
                  <td className="px-5 py-3 align-top font-mono text-xs text-slate-600 max-w-[200px] truncate">
                    {field.sampleValue}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function MappingsTable({
  mappings,
  statusFilter,
  onStatusFilterChange,
  searchQuery,
  onSearchQueryChange,
}: {
  mappings: MappingRule[];
  statusFilter: MappingStatus | 'all';
  onStatusFilterChange: (status: MappingStatus | 'all') => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
}) {
  const filteredMappings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mappings.filter((rule) => {
      if (statusFilter !== 'all' && rule.status !== statusFilter) {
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
  }, [mappings, statusFilter, searchQuery]);

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Field Transformation Mappings
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {filteredMappings.length} of {mappings.length} rules shown
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Filter field path or expression..."
              aria-label="Filter mappings"
              className="h-9 w-64 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Mapping status filter"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'approved', label: 'Approved' },
                { id: 'needs_review', label: 'Review' },
                { id: 'conflict', label: 'Conflict' },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => onStatusFilterChange(option.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  statusFilter === option.id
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

      {filteredMappings.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500">
          {mappings.length === 0
            ? 'No mapping rules generated for this project yet.'
            : 'No mapping rules match the current filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-5 py-2.5">Source -&gt; Target</th>
                <th className="px-4 py-2.5">Transform</th>
                <th className="px-4 py-2.5">Expression &amp; citations</th>
                <th className="px-4 py-2.5 text-right">Confidence</th>
                <th className="px-5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMappings.map((rule) => {
                const statusInfo = STATUS_META[rule.status];
                const StatusIcon = statusInfo.Icon;
                return (
                  <tr
                    key={rule.id}
                    className="transition-colors duration-150 hover:bg-slate-50"
                  >
                    <td className="px-5 py-3.5 align-top">
                      <div className="flex flex-col gap-1">
                        {rule.sourcePaths.map((src) => (
                          <span
                            key={src}
                            className="font-mono text-xs text-slate-700"
                          >
                            {src}
                          </span>
                        ))}
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900">
                          <ArrowRight className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                          <span className="font-mono">{rule.targetPath}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs capitalize text-slate-600 whitespace-nowrap">
                      {rule.transformationType}
                    </td>
                    <td className="px-4 py-3.5 align-top max-w-md">
                      <code className="block overflow-x-auto rounded bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 border border-slate-200">
                        {rule.transformationLogic}
                      </code>
                      <p className="mt-1.5 text-xs text-slate-600">
                        {rule.reasoning}
                      </p>
                      {rule.citations.length > 0 && (
                        <p className="mt-1 text-xs text-slate-500">
                          Sources: {rule.citations.join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {rule.confidence}%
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
  );
}

function RisksList({ risks }: { risks: RiskAlert[] }) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Validation &amp; Risk Alerts
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Automated checks across types, required targets, enums, and length limits
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {risks.length} alerts
        </span>
      </div>

      {risks.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500">
          No risk alerts flagged for this project.
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {risks.map((risk) => {
            const meta = RISK_META[risk.severity];
            const Icon = meta.Icon;
            return (
              <li key={risk.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${meta.textClass}`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {meta.label}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-500">
                    {risk.category.replace('_', ' ')}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono text-slate-800">
                    {risk.fieldPath}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-900">{risk.message}</p>
                <p className="mt-1 text-xs text-slate-600">
                  Suggested fix: {risk.suggestedFix}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function ProjectWorkspace({
  project,
  activeSection,
  onSelectSection,
  onSwitchToPreset,
}: ProjectWorkspaceProps) {
  const [statusFilter, setStatusFilter] = useState<MappingStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [contextRailOpen, setContextRailOpen] = useState(false);

  const isCompletelyEmpty =
    project.sourceSchema.length === 0 &&
    project.targetSchema.length === 0 &&
    project.mappings.length === 0 &&
    !project.smeNotes.trim();

  const liveRisks = useMemo(
    () => analyzeIntegrationRisks(project, project.risks),
    [project]
  );
  const approvedCount = project.mappings.filter(
    (m) => m.status === 'approved'
  ).length;
  const reviewOrConflictCount = project.mappings.filter(
    (m) => m.status !== 'approved'
  ).length;
  const highRiskCount = liveRisks.filter((r) => r.severity === 'high').length;
  const csvRowCount = Math.max(
    0,
    parseCsvRows(project.historicalMappingsCsv).length - 1
  );

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{project.sourceSystemName}</span>
            <span aria-hidden="true">-&gt;</span>
            <span>{project.targetSystemName}</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900">
            {project.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600">
          <div>
            <span className="text-slate-500">Source fields: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {project.sourceSchema.length}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Target fields: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {project.targetSchema.length}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Mappings approved: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {approvedCount}/{project.mappings.length}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Open items: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {reviewOrConflictCount + highRiskCount}
            </span>
          </div>

          {!isCompletelyEmpty && (
            <button
              type="button"
              onClick={() => setContextRailOpen((prev) => !prev)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {contextRailOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5 text-slate-500" />
              )}
              Knowledge Context
            </button>
          )}
        </div>
      </div>

      {isCompletelyEmpty ? (
        <section className="mt-8 rounded-lg border border-slate-200 bg-white px-6 py-14 text-center">
          <Layers className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
            Blank Custom Project Ready
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            Ingest source and target API specs, historical mapping CSVs, and SME rules to populate this project, or load one of the enterprise presets.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onSelectSection('ingest')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              Open Knowledge Hub
            </button>
            <button
              type="button"
              onClick={() => onSwitchToPreset('sap-s4-material-servicenow-cmdb')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Load SAP S/4HANA Preset
            </button>
            <button
              type="button"
              onClick={() => onSwitchToPreset('coupa-po-servicenow-proc')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Load Coupa PO Preset
            </button>
          </div>
        </section>
      ) : (
        <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-start">
          {contextRailOpen && (
            <aside className="w-full shrink-0 rounded-lg border border-slate-200 bg-white lg:w-80">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Ingested Knowledge
                </h2>
                <button
                  type="button"
                  onClick={() => onSelectSection('ingest')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                >
                  Edit buckets
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="px-4 py-3">
                  <div className="font-medium text-slate-900">
                    1. Source Schema
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    {project.sourceSystemName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {project.sourceSchema.length}
                    </span>{' '}
                    fields
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="font-medium text-slate-900">
                    2. Target Schema
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    {project.targetSystemName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {project.targetSchema.length}
                    </span>{' '}
                    fields
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="font-medium text-slate-900">
                    3. Historical CSV
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    <span className="font-mono tabular-nums">
                      {csvRowCount}
                    </span>{' '}
                    reference mapping rows
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="font-medium text-slate-900">
                    4. SME Rules Summary
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-slate-600 line-clamp-6">
                    {project.smeNotes || 'No SME notes added yet.'}
                  </p>
                </div>
              </div>
            </aside>
          )}

          <div className="min-w-0 flex-1 space-y-8">
            {activeSection === 'overview' && (
              <>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <section className="rounded-lg border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        SME Business Rules &amp; Notes
                      </h2>
                      <button
                        type="button"
                        onClick={() => onSelectSection('ingest')}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                      >
                        Edit in Hub
                      </button>
                    </div>
                    <pre className="mt-3 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                      {project.smeNotes || 'No SME rules entered yet.'}
                    </pre>
                  </section>

                  <section className="rounded-lg border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 text-slate-500 shrink-0" />
                        <h2 className="font-display text-base font-semibold text-slate-900">
                          Historical Mapping CSV Snippet
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectSection('ingest')}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                      >
                        Edit CSV
                      </button>
                    </div>
                    <pre className="mt-3 overflow-x-auto rounded border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700">
                      {project.historicalMappingsCsv}
                    </pre>
                  </section>
                </div>

                <MappingsTable
                  mappings={project.mappings}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                />

                <RisksList risks={liveRisks} />

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                  <SchemaTable
                    title="Source Schema"
                    systemLabel={project.sourceSystemName}
                    fields={project.sourceSchema}
                  />
                  <SchemaTable
                    title="Target Schema"
                    systemLabel={project.targetSystemName}
                    fields={project.targetSchema}
                  />
                </div>
              </>
            )}

            {activeSection === 'risks' && <RisksList risks={liveRisks} />}
          </div>
        </div>
      )}
    </main>
  );
}
