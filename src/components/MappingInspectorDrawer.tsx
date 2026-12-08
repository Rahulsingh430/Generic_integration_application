import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Play,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  IntegrationProject,
  MappingRule,
  MappingStatus,
  TransformationType,
} from '../types/integration';
import {
  evaluateTransformationRule,
  type RuleEvaluationResult,
} from '../utils/expressionEvaluator';
import { parseCsvRows, schemaFieldsToSampleJson } from '../utils/schemaParser';

interface MappingInspectorDrawerProps {
  rule: MappingRule | null;
  project: IntegrationProject;
  sourceSpecText: string;
  onClose: () => void;
  onUpdateRule: (ruleId: string, patch: Partial<MappingRule>) => void;
  onDeleteRule: (ruleId: string) => void;
}

export function getConfidenceBadgeClasses(confidence: number): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  if (confidence > 90) {
    return {
      bg: 'bg-emerald-50',
      text: 'text-emerald-700',
      border: 'border-emerald-200',
      label: `${confidence}%`,
    };
  }
  if (confidence >= 70) {
    return {
      bg: 'bg-amber-50',
      text: 'text-amber-700',
      border: 'border-amber-200',
      label: `${confidence}%`,
    };
  }
  return {
    bg: 'bg-red-50',
    text: 'text-red-700',
    border: 'border-red-200',
    label: `${confidence}%`,
  };
}

const STATUS_BADGE: Record<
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

function findMatchedContextLines(
  rule: MappingRule,
  smeNotes: string,
  csvText: string
): { matchedSmeLines: string[]; matchedCsvRows: string[] } {
  const leafTokens = [
    ...rule.sourcePaths.map((p) => p.split('.').pop()?.toLowerCase() ?? ''),
    rule.targetPath.split('.').pop()?.toLowerCase() ?? '',
  ].filter((t) => t.length > 2);

  const noteNumbers = rule.citations
    .map((c) => {
      const m = c.match(/SME Note #(\d+)/i);
      return m ? m[1] : null;
    })
    .filter((v): v is string => Boolean(v));

  const smeLines = smeNotes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matchedSmeLines = smeLines.filter((line) => {
    const lower = line.toLowerCase();
    const matchesNumber = noteNumbers.some((num) => line.startsWith(`${num}.`));
    const matchesField = leafTokens.some((tok) => lower.includes(tok));
    return matchesNumber || matchesField;
  });

  const csvRows = parseCsvRows(csvText);
  const dataRows = csvRows.slice(1);
  const matchedCsvRows = dataRows
    .filter((row) => {
      const joined = row.join(' ').toLowerCase();
      return leafTokens.some((tok) => joined.includes(tok));
    })
    .map((row) => row.join(' · '));

  return {
    matchedSmeLines: matchedSmeLines.slice(0, 3),
    matchedCsvRows: matchedCsvRows.slice(0, 3),
  };
}

export function MappingInspectorDrawer({
  rule,
  project,
  sourceSpecText,
  onClose,
  onUpdateRule,
  onDeleteRule,
}: MappingInspectorDrawerProps) {
  const [draftLogic, setDraftLogic] = useState('');
  const [draftType, setDraftType] = useState<TransformationType>('direct');
  const [sampleJsonText, setSampleJsonText] = useState('');
  const [testResult, setTestResult] = useState<RuleEvaluationResult | null>(null);

  useEffect(() => {
    if (!rule) return;
    setDraftLogic(rule.transformationLogic);
    setDraftType(rule.transformationType);
    const fallbackSample =
      sourceSpecText.trim().startsWith('{')
        ? sourceSpecText
        : schemaFieldsToSampleJson(project.sourceSchema) || '{}';
    setSampleJsonText(fallbackSample);
    setTestResult(
      evaluateTransformationRule(rule.transformationLogic, fallbackSample)
    );
  }, [rule?.id]);

  useEffect(() => {
    if (!rule) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [rule, onClose]);

  const contextMatches = useMemo(() => {
    if (!rule) return { matchedSmeLines: [], matchedCsvRows: [] };
    return findMatchedContextLines(
      rule,
      project.smeNotes,
      project.historicalMappingsCsv
    );
  }, [rule, project.smeNotes, project.historicalMappingsCsv]);

  if (!rule) return null;

  const confidenceStyle = getConfidenceBadgeClasses(rule.confidence);
  const statusInfo = STATUS_BADGE[rule.status];
  const StatusIcon = statusInfo.Icon;
  const isLogicDirty =
    draftLogic !== rule.transformationLogic ||
    draftType !== rule.transformationType;

  const handleTestLive = () => {
    setTestResult(evaluateTransformationRule(draftLogic, sampleJsonText));
  };

  const commitEdits = (nextStatus?: MappingStatus) => {
    onUpdateRule(rule.id, {
      transformationLogic: draftLogic,
      transformationType: draftType,
      ...(nextStatus ? { status: nextStatus } : {}),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/30"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Inspect mapping to ${rule.targetPath}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${confidenceStyle.bg} ${confidenceStyle.text} ${confidenceStyle.border}`}
              >
                {confidenceStyle.label} confidence
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium ${statusInfo.textClass}`}
              >
                <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                {statusInfo.label}
              </span>
            </div>
            <h2 className="mt-2 truncate font-mono text-base font-semibold text-slate-900">
              {rule.targetPath}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close mapping inspector"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Field Bridge
            </h3>
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="space-y-1">
                {rule.sourcePaths.map((src) => (
                  <div
                    key={src}
                    className="font-mono text-xs font-medium text-slate-800"
                  >
                    {src}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2 border-t border-slate-200 pt-2">
                <ArrowRight className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {rule.targetPath}
                </span>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              AI Reasoning &amp; Citations
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-800">
              {rule.reasoning}
            </p>

            {rule.citations.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-700">Citations:</span>
                <span>{rule.citations.join(' · ')}</span>
              </div>
            )}

            {(contextMatches.matchedSmeLines.length > 0 ||
              contextMatches.matchedCsvRows.length > 0) && (
              <div className="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                {contextMatches.matchedSmeLines.length > 0 && (
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                      <BookOpen className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <span>Matched SME Business Rules</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-700">
                      {contextMatches.matchedSmeLines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {contextMatches.matchedCsvRows.length > 0 && (
                  <div
                    className={
                      contextMatches.matchedSmeLines.length > 0
                        ? 'border-t border-slate-200 pt-2.5'
                        : ''
                    }
                  >
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <span>Matched Historical CSV Entries</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-700">
                      {contextMatches.matchedCsvRows.map((row, i) => (
                        <li key={i}>{row}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Transformation Logic
              </h3>
              <select
                aria-label="Transformation type"
                value={draftType}
                onChange={(e) =>
                  setDraftType(e.target.value as TransformationType)
                }
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="direct">Direct</option>
                <option value="formula">Formula</option>
                <option value="lookup">Lookup</option>
                <option value="default">Default</option>
              </select>
            </div>

            <textarea
              value={draftLogic}
              onChange={(e) => setDraftLogic(e.target.value)}
              rows={4}
              spellCheck={false}
              aria-label="Transformation expression"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />

            {isLogicDirty && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-amber-700">
                  Unsaved expression changes
                </span>
                <button
                  type="button"
                  onClick={() => commitEdits()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Expression
                </button>
              </div>
            )}
          </section>

          <section className="space-y-3 border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Live Rule Sandbox
              </h3>
              <button
                type="button"
                onClick={handleTestLive}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Play className="h-3 w-3" />
                Test Rule Live
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Sample Source JSON Input
              </label>
              <textarea
                value={sampleJsonText}
                onChange={(e) => setSampleJsonText(e.target.value)}
                rows={6}
                spellCheck={false}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {testResult && (
              <div
                className={`rounded-lg border p-3 ${
                  testResult.ok
                    ? 'border-emerald-200 bg-emerald-50'
                    : 'border-red-200 bg-red-50'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-medium">
                  <span
                    className={
                      testResult.ok ? 'text-emerald-800' : 'text-red-800'
                    }
                  >
                    {testResult.ok ? 'Transformed Output' : 'Evaluation Error'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-600">
                    {testResult.outputType}
                  </span>
                </div>
                <pre
                  className={`mt-1.5 overflow-x-auto font-mono text-xs ${
                    testResult.ok ? 'text-slate-900' : 'text-red-700'
                  }`}
                >
                  {testResult.ok ? testResult.formattedOutput : testResult.error}
                </pre>
              </div>
            )}
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={() => {
              onDeleteRule(rule.id);
              onClose();
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            Reject
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                commitEdits('needs_review');
                onClose();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-50 whitespace-nowrap shrink-0"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Flag for SME Review
            </button>

            <button
              type="button"
              onClick={() => {
                commitEdits('approved');
                onClose();
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Approve
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
