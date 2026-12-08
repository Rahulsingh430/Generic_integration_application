import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Database,
  FileCode2,
  FileSpreadsheet,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import type { IntegrationProject, SchemaField } from '../types/integration';
import { parseCsvRows, parseSchemaInput } from '../utils/schemaParser';

interface KnowledgeIngestionHubProps {
  project: IntegrationProject;
  sourceSpecText: string;
  targetSpecText: string;
  onSourceSpecTextChange: (text: string) => void;
  onTargetSpecTextChange: (text: string) => void;
  onUpdateProject: (patch: Partial<IntegrationProject>) => void;
}

interface ParseFeedback {
  status: 'success' | 'error';
  message: string;
}

const SAMPLE_OPENAPI_SNIPPET = `{
  "openapi": "3.0.3",
  "components": {
    "schemas": {
      "CustomerAccount": {
        "type": "object",
        "required": ["accountId", "companyName", "status"],
        "properties": {
          "accountId": {
            "type": "string",
            "example": "ACC-90412",
            "description": "Primary ERP customer account identifier."
          },
          "companyName": {
            "type": "string",
            "example": "Northwind Logistics Inc."
          },
          "annualRevenue": {
            "type": "number",
            "example": 4250000.50
          },
          "status": {
            "type": "string",
            "enum": ["ACTIVE", "HOLD", "CLOSED"],
            "example": "ACTIVE"
          },
          "updatedAt": {
            "type": "string",
            "format": "date-time",
            "example": "2026-11-30T14:22:00Z"
          }
        }
      }
    }
  }
}`;

const SAMPLE_TARGET_JSON_SNIPPET = `{
  "account": {
    "external_key": "ACC-90412",
    "name": "Northwind Logistics Inc.",
    "annual_revenue_usd": 4250000.50,
    "is_active": true,
    "last_synced": "2026-11-30 14:22:00"
  }
}`;

function SchemaSpecBucket({
  bucketTitle,
  bucketSubtitle,
  systemLabel,
  systemName,
  onSystemNameChange,
  specText,
  onSpecTextChange,
  fields,
  onFieldsParsed,
  onRemoveField,
  idPrefix,
  samplePayload,
}: {
  bucketTitle: string;
  bucketSubtitle: string;
  systemLabel: string;
  systemName: string;
  onSystemNameChange: (name: string) => void;
  specText: string;
  onSpecTextChange: (text: string) => void;
  fields: SchemaField[];
  onFieldsParsed: (fields: SchemaField[]) => void;
  onRemoveField: (fieldId: string) => void;
  idPrefix: string;
  samplePayload: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filenameHint, setFilenameHint] = useState<string>('');
  const [feedback, setFeedback] = useState<ParseFeedback | null>(null);
  const [showTree, setShowTree] = useState<boolean>(true);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setFilenameHint(file.name);
      onSpecTextChange(content);
      const result = parseSchemaInput(content, {
        idPrefix,
        filenameHint: file.name,
      });
      onFieldsParsed(result.fields);
      setFeedback({
        status: 'success',
        message: `Loaded ${file.name} (${result.formatDetected.toUpperCase()}) · Extracted ${result.fields.length} fields.`,
      });
    } catch (err) {
      setFeedback({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to parse the uploaded file.',
      });
    } finally {
      event.target.value = '';
    }
  };

  const handleParseClick = () => {
    try {
      const result = parseSchemaInput(specText, {
        idPrefix,
        filenameHint,
      });
      onFieldsParsed(result.fields);
      setFeedback({
        status: 'success',
        message: `Parsed ${result.fields.length} schema fields (${result.formatDetected.toUpperCase()}).`,
      });
    } catch (err) {
      setFeedback({
        status: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to parse schema payload.',
      });
    }
  };

  return (
    <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-blue-600 shrink-0" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              {bucketTitle}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{bucketSubtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.yaml,.yml,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" />
            Upload .json / .yaml / .csv
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div>
          <label className="block text-xs font-medium text-slate-700">
            {systemLabel}
          </label>
          <input
            type="text"
            value={systemName}
            onChange={(e) => onSystemNameChange(e.target.value)}
            placeholder="e.g., SAP S/4HANA Cloud (API_PRODUCT_SRV)"
            className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-700">
              Raw JSON, OpenAPI, YAML, or CSV Specification
            </label>
            {!specText.trim() && (
              <button
                type="button"
                onClick={() => {
                  setFilenameHint('');
                  onSpecTextChange(samplePayload);
                  setFeedback(null);
                }}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
              >
                Insert sample payload
              </button>
            )}
          </div>
          <textarea
            value={specText}
            onChange={(e) => {
              onSpecTextChange(e.target.value);
              if (feedback) setFeedback(null);
            }}
            rows={9}
            spellCheck={false}
            placeholder="Paste an OpenAPI 3.x JSON/YAML spec, raw JSON sample payload, or CSV schema dictionary..."
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleParseClick}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white transition-colors duration-150 hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5 shrink-0" />
            Parse Schema Fields
          </button>

          <button
            type="button"
            onClick={() => setShowTree((prev) => !prev)}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            {showTree ? 'Hide' : 'Show'} extracted tree (
            <span className="font-mono tabular-nums">{fields.length}</span>)
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2 text-xs ${
              feedback.status === 'success'
                ? 'text-emerald-700'
                : 'text-red-700'
            }`}
          >
            {feedback.status === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      {showTree && (
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>Extracted Schema Tree</span>
            <span className="font-mono tabular-nums">
              {fields.length} {fields.length === 1 ? 'field' : 'fields'}
            </span>
          </div>

          {fields.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No fields extracted yet. Upload a spec file or paste JSON above and click Parse Schema Fields.
            </p>
          ) : (
            <ul className="mt-2.5 max-h-56 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 bg-white">
              {fields.map((field) => (
                <li
                  key={field.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-medium text-slate-900 truncate">
                        {field.path}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono text-slate-500">
                        {field.type}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500">
                        {field.required ? 'Required' : 'Optional'}
                      </span>
                    </div>
                    {field.sampleValue && (
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                        Sample: {field.sampleValue}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveField(field.id)}
                    aria-label={`Remove field ${field.path}`}
                    className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export function KnowledgeIngestionHub({
  project,
  sourceSpecText,
  targetSpecText,
  onSourceSpecTextChange,
  onTargetSpecTextChange,
  onUpdateProject,
}: KnowledgeIngestionHubProps) {
  const csvInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);
  const [csvViewMode, setCsvViewMode] = useState<'edit' | 'preview'>('edit');
  const [csvNotice, setCsvNotice] = useState<string | null>(null);
  const [notesNotice, setNotesNotice] = useState<string | null>(null);

  const parsedCsvRows = parseCsvRows(project.historicalMappingsCsv);
  const csvHeaders = parsedCsvRows[0] ?? [];
  const csvDataRows = parsedCsvRows.slice(1);

  const smeLinesCount = project.smeNotes
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '').length;

  const handleCsvUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      onUpdateProject({ historicalMappingsCsv: content });
      const rows = parseCsvRows(content);
      setCsvNotice(
        `Loaded ${file.name} · ${Math.max(0, rows.length - 1)} historical rows.`
      );
    } finally {
      event.target.value = '';
    }
  };

  const handleNotesUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      onUpdateProject({ smeNotes: content });
      setNotesNotice(`Imported ${file.name} into SME Business Rules.`);
    } finally {
      event.target.value = '';
    }
  };

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Knowledge Ingestion Hub</span>
            <span aria-hidden="true">·</span>
            <span>{project.name}</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900">
            1. Ingest Integration Context &amp; Schemas
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Feed API specs, historical mapping CSVs, and SME business rules into the active project. Every change updates project context immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600 shrink-0">
          <div>
            <span className="text-slate-500">Source: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {project.sourceSchema.length} fields
            </span>
          </div>
          <div>
            <span className="text-slate-500">Target: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {project.targetSchema.length} fields
            </span>
          </div>
          <div>
            <span className="text-slate-500">CSV history: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {csvDataRows.length} rows
            </span>
          </div>
          <div>
            <span className="text-slate-500">SME rules: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {smeLinesCount} lines
            </span>
          </div>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <SchemaSpecBucket
          bucketTitle="Bucket 1. Source System API Spec"
          bucketSubtitle="Upload OpenAPI, JSON sample, YAML, or CSV to extract source schema fields."
          systemLabel="Source System Name"
          systemName={project.sourceSystemName}
          onSystemNameChange={(name) =>
            onUpdateProject({ sourceSystemName: name })
          }
          specText={sourceSpecText}
          onSpecTextChange={onSourceSpecTextChange}
          fields={project.sourceSchema}
          onFieldsParsed={(fields) =>
            onUpdateProject({ sourceSchema: fields })
          }
          onRemoveField={(fieldId) =>
            onUpdateProject({
              sourceSchema: project.sourceSchema.filter(
                (f) => f.id !== fieldId
              ),
            })
          }
          idPrefix="src"
          samplePayload={SAMPLE_OPENAPI_SNIPPET}
        />

        <SchemaSpecBucket
          bucketTitle="Bucket 2. Target System API Spec"
          bucketSubtitle="Upload target payload, OpenAPI schema, YAML, or CSV to extract destination fields."
          systemLabel="Target System Name"
          systemName={project.targetSystemName}
          onSystemNameChange={(name) =>
            onUpdateProject({ targetSystemName: name })
          }
          specText={targetSpecText}
          onSpecTextChange={onTargetSpecTextChange}
          fields={project.targetSchema}
          onFieldsParsed={(fields) =>
            onUpdateProject({ targetSchema: fields })
          }
          onRemoveField={(fieldId) =>
            onUpdateProject({
              targetSchema: project.targetSchema.filter(
                (f) => f.id !== fieldId
              ),
            })
          }
          idPrefix="tgt"
          samplePayload={SAMPLE_TARGET_JSON_SNIPPET}
        />

        <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-blue-600 shrink-0" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Bucket 3. Historical Mappings (RAG Context)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Upload or edit past mapping CSVs (Source, Target, Logic, Project) to preserve naming conventions.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                Upload .csv
              </button>
            </div>
          </div>

          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Historical CSV view mode"
                className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                <button
                  type="button"
                  onClick={() => setCsvViewMode('edit')}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    csvViewMode === 'edit'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Edit Raw CSV
                </button>
                <button
                  type="button"
                  onClick={() => setCsvViewMode('preview')}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    csvViewMode === 'preview'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Preview Rows ({csvDataRows.length})
                </button>
              </div>

              {!project.historicalMappingsCsv.trim() && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject({
                      historicalMappingsCsv:
                        'Source,Target,Logic,Project\nCustomer.Id,Account.ExternalId,"Prefix ERP-",Global CRM Sync\n',
                    })
                  }
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                >
                  Insert sample CSV
                </button>
              )}
            </div>

            {csvViewMode === 'edit' ? (
              <textarea
                value={project.historicalMappingsCsv}
                onChange={(e) => {
                  onUpdateProject({ historicalMappingsCsv: e.target.value });
                  if (csvNotice) setCsvNotice(null);
                }}
                rows={10}
                spellCheck={false}
                placeholder="Source,Target,Logic,Project"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            ) : (
              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                {csvHeaders.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    No CSV headers found. Switch to Edit Raw CSV or upload a CSV file.
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                        {csvHeaders.map((header, idx) => (
                          <th key={`${header}-${idx}`} className="px-3 py-2 whitespace-nowrap">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {csvDataRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={csvHeaders.length}
                            className="px-3 py-6 text-center text-slate-500"
                          >
                            Header parsed, zero data rows present.
                          </td>
                        </tr>
                      ) : (
                        csvDataRows.map((row, rowIdx) => (
                          <tr key={rowIdx} className="hover:bg-slate-50">
                            {csvHeaders.map((_, colIdx) => (
                              <td
                                key={colIdx}
                                className="px-3 py-2 font-mono text-[11px] text-slate-700 align-top"
                              >
                                {row[colIdx] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {csvNotice ? (
                  <span className="text-emerald-700">{csvNotice}</span>
                ) : (
                  'Changes sync to active project immediately'
                )}
              </span>
              <span className="font-mono tabular-nums">
                {csvDataRows.length} historical rows
              </span>
            </div>
          </div>
        </section>

        <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-600 shrink-0" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Bucket 4. SME Business Rules &amp; Tribal Knowledge
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Capture picklist translations, unit conversions, null-handling policies, and domain edge cases.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={notesInputRef}
                type="file"
                accept=".txt,.md,.markdown"
                onChange={handleNotesUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => notesInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                Upload .txt / .md
              </button>
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700">
                  SME Notes &amp; Transformation Guidelines
                </label>
                {!project.smeNotes.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject({
                        smeNotes:
                          '1. Unit Normalization: Convert ERP unit codes (ST, PC) to English labels (Each).\n2. Null Handling: Suppress zero-value weights rather than emitting "0 kg".\n3. Key Coalescing: Prefix external identifiers with source system code to prevent collisions.',
                      })
                    }
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
                  >
                    Insert rule template
                  </button>
                )}
              </div>
              <textarea
                value={project.smeNotes}
                onChange={(e) => {
                  onUpdateProject({ smeNotes: e.target.value });
                  if (notesNotice) setNotesNotice(null);
                }}
                rows={11}
                placeholder="Document SME picklist translations, coalesce rules, truncation constraints, and legacy quirks..."
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {notesNotice ? (
                  <span className="text-emerald-700">{notesNotice}</span>
                ) : (
                  'Saved directly to active project state'
                )}
              </span>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <Database className="h-3.5 w-3.5 text-slate-400" />
                <span>{smeLinesCount} lines</span>
                <span aria-hidden="true">·</span>
                <span>{project.smeNotes.length} chars</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
