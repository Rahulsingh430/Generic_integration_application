import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  RotateCcw,
} from 'lucide-react';
import type { IntegrationProject } from '../types/integration';
import {
  buildFunctionalSpecRows,
  buildSampleSourcePayload,
  downloadTextFile,
  generateJavaScriptMapper,
  generateJsonataExpression,
  generateMappingSpecCsv,
  getExportableMappings,
  runSampleIntegrationTest,
} from '../utils/exportGenerator';
import type { WorkbenchSection } from './TopNav';

interface ExportHandoffViewProps {
  project: IntegrationProject;
  sourceSpecText: string;
  onNavigateSection: (section: WorkbenchSection) => void;
}

type CodeFormat = 'jsonata' | 'javascript';

function slugifyFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'integration_project'
  );
}

export function ExportHandoffView({
  project,
  sourceSpecText,
  onNavigateSection,
}: ExportHandoffViewProps) {
  const [includeNeedsReview, setIncludeNeedsReview] = useState(false);
  const [codeFormat, setCodeFormat] = useState<CodeFormat>('jsonata');
  const [sampleInputText, setSampleInputText] = useState('');
  const [copiedTarget, setCopiedTarget] = useState<
    'csv' | 'code' | 'output' | null
  >(null);

  const defaultSampleInput = useMemo(() => {
    if (sourceSpecText.trim().startsWith('{')) {
      try {
        JSON.parse(sourceSpecText);
        return sourceSpecText;
      } catch {
        return buildSampleSourcePayload(project);
      }
    }
    return buildSampleSourcePayload(project);
  }, [project, sourceSpecText]);

  useEffect(() => {
    setSampleInputText(defaultSampleInput);
  }, [project.id, defaultSampleInput]);

  const approvedCount = project.mappings.filter(
    (m) => m.status === 'approved'
  ).length;
  const reviewCount = project.mappings.filter(
    (m) => m.status === 'needs_review'
  ).length;
  const conflictCount = project.mappings.filter(
    (m) => m.status === 'conflict'
  ).length;

  const exportOptions = useMemo(
    () => ({ includeNeedsReview }),
    [includeNeedsReview]
  );

  const exportableRules = useMemo(
    () => getExportableMappings(project, exportOptions),
    [project, exportOptions]
  );

  const specRows = useMemo(() => buildFunctionalSpecRows(project), [project]);
  const csvContent = useMemo(() => generateMappingSpecCsv(project), [project]);

  const codeContent = useMemo(
    () =>
      codeFormat === 'jsonata'
        ? generateJsonataExpression(project, exportOptions)
        : generateJavaScriptMapper(project, exportOptions),
    [project, codeFormat, exportOptions]
  );

  const testRun = useMemo(
    () => runSampleIntegrationTest(project, sampleInputText, exportOptions),
    [project, sampleInputText, exportOptions]
  );

  const fileSlug = slugifyFilename(project.id || project.name);

  const handleCopy = async (
    target: 'csv' | 'code' | 'output',
    text: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((curr) => (curr === target ? null : curr));
      }, 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleDownloadTestBundle = () => {
    let parsedInput: unknown = sampleInputText;
    try {
      parsedInput = JSON.parse(sampleInputText);
    } catch {
      // keep raw string if user typed invalid JSON
    }
    const bundle = {
      project: project.name,
      sourceSystem: project.sourceSystemName,
      targetSystem: project.targetSystemName,
      rulesEvaluated: testRun.rulesEvaluated,
      sampleInput: parsedInput,
      expectedTargetOutput: testRun.targetOutputObject,
    };
    downloadTextFile(
      `${fileSlug}_test_payload.json`,
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const isEmptyProject =
    project.mappings.length === 0 && project.sourceSchema.length === 0;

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
            3. Export &amp; Developer Handoff Suite
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Download SME sign-off spreadsheets, production transformation code, and verified JSON test payloads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 shrink-0">
          <div>
            <span className="text-slate-500">Approved: </span>
            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
              {approvedCount}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Needs review: </span>
            <span className="font-mono font-semibold text-amber-700 tabular-nums">
              {reviewCount}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Conflicts: </span>
            <span className="font-mono font-semibold text-red-700 tabular-nums">
              {conflictCount}
            </span>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={includeNeedsReview}
              onChange={(e) => setIncludeNeedsReview(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
            />
            <span className="whitespace-nowrap">
              Include Needs Review in code ({reviewCount})
            </span>
          </label>
        </div>
      </div>

      {isEmptyProject ? (
        <section className="mt-8 rounded-lg border border-slate-200 bg-white px-6 py-14 text-center">
          <FileJson className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
            Nothing to Export Yet
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            Ingest source/target schemas and generate or author mapping rules before exporting functional specs and transformation code.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateSection('ingest')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              1. Ingest Knowledge
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('workspace')}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              2. Mapping Workspace
            </button>
          </div>
        </section>
      ) : (
        <div className="mt-8 space-y-8">
          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-blue-600 shrink-0" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    1. Functional Mapping Specification (.csv)
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Complete specification with Source Path, Target Path, Data Types, Logic, Confidence, Citations, and Approval Status for SME sign-off.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy('csv', csvContent)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {copiedTarget === 'csv' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedTarget === 'csv' ? 'Copied' : 'Copy CSV'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `${fileSlug}_mapping_spec.csv`,
                      csvContent,
                      'text/csv;charset=utf-8'
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .csv
                </button>
              </div>
            </div>

            {specRows.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                No mapping rules created yet. Generate mappings in 2. Mapping Workspace first.
              </div>
            ) : (
              <div className="max-h-72 overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="sticky top-0 border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                      <th className="px-4 py-2.5">Source Path</th>
                      <th className="px-4 py-2.5">Target Path</th>
                      <th className="px-4 py-2.5">Data Types</th>
                      <th className="px-4 py-2.5">Transformation Logic</th>
                      <th className="px-4 py-2.5 text-right">Confidence</th>
                      <th className="px-4 py-2.5">Citations</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {specRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-slate-800 align-top">
                          {row.sourcePath}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900 align-top">
                          {row.targetPath}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap align-top">
                          {row.dataTypes}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700 max-w-xs truncate align-top">
                          {row.transformationLogic}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap align-top">
                          {row.confidenceScore}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 max-w-[220px] truncate align-top">
                          {row.citations || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap align-top">
                          {row.approvalStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-blue-600 shrink-0" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    2. Executable Transformation Code
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Generated from {exportableRules.length}{' '}
                  {includeNeedsReview ? 'approved & reviewable' : 'approved'}{' '}
                  mapping rules.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="group"
                  aria-label="Executable code format"
                  className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    onClick={() => setCodeFormat('jsonata')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      codeFormat === 'jsonata'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    JSONata (SAP / MuleSoft)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeFormat('javascript')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      codeFormat === 'javascript'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    JavaScript / Node.js
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy('code', codeContent)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {copiedTarget === 'code' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedTarget === 'code' ? 'Copied' : 'Copy Code'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      codeFormat === 'jsonata'
                        ? `${fileSlug}_transform.jsonata`
                        : `${fileSlug}_mapper.js`,
                      codeContent,
                      'text/plain;charset=utf-8'
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download{' '}
                  {codeFormat === 'jsonata' ? '.jsonata' : '.js'}
                </button>
              </div>
            </div>

            <pre className="max-h-96 overflow-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
              {codeContent}
            </pre>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <FileJson className="h-4 w-4 text-blue-600 shrink-0" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    3. Sample Integration Test Payload (.json)
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Edit the generated Source JSON on the left to inspect the exact transformed Target JSON output on the right.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadTestBundle}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Download Test Bundle (.json)
              </button>
            </div>

            <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
              <div className="flex flex-col p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-800">
                    Source Input Payload ({project.sourceSystemName})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSampleInputText(defaultSampleInput)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `${fileSlug}_source_sample.json`,
                          sampleInputText,
                          'application/json;charset=utf-8'
                        )
                      }
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                    >
                      Download input
                    </button>
                  </div>
                </div>
                <textarea
                  value={sampleInputText}
                  onChange={(e) => setSampleInputText(e.target.value)}
                  rows={14}
                  spellCheck={false}
                  aria-label="Sample source JSON input"
                  className="mt-2.5 flex-1 rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-col p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-800">
                    Expected Target Output ({project.targetSystemName})
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy('output', testRun.targetOutputJson)
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      {copiedTarget === 'output' ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedTarget === 'output' ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `${fileSlug}_target_output.json`,
                          testRun.targetOutputJson,
                          'application/json;charset=utf-8'
                        )
                      }
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                    >
                      Download output
                    </button>
                  </div>
                </div>

                <pre className="mt-2.5 flex-1 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-emerald-300">
                  {testRun.targetOutputJson}
                </pre>

                {testRun.fieldErrors.length > 0 && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {testRun.fieldErrors.length} expression error(s) on sample input:
                      </span>
                    </div>
                    <ul className="mt-1 space-y-0.5 font-mono text-[11px]">
                      {testRun.fieldErrors.map((fe) => (
                        <li key={fe.targetPath}>
                          {fe.targetPath}: {fe.error}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
