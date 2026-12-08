import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type {
  MappingRule,
  SchemaField,
  TransformationType,
} from '../types/integration';

interface AddMappingModalProps {
  open: boolean;
  sourceSchema: SchemaField[];
  targetSchema: SchemaField[];
  initialTargetPath?: string;
  initialSourcePath?: string;
  onClose: () => void;
  onCreateRule: (rule: MappingRule) => void;
}

function buildStarterExpression(
  sources: string[],
  type: TransformationType
): string {
  if (type === 'default') return "'DEFAULT_VALUE'";
  if (sources.length === 0) return "''";
  if (sources.length === 1) {
    const src = sources[0];
    if (type === 'lookup') {
      return `$lookup({ 'CODE': 'Label' }, ${src})`;
    }
    return src;
  }
  return sources.map((s) => `\${${s}}`).join(' - ').replace(/^/, '`').concat('`');
}

export function AddMappingModal({
  open,
  sourceSchema,
  targetSchema,
  initialTargetPath,
  initialSourcePath,
  onClose,
  onCreateRule,
}: AddMappingModalProps) {
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [targetPath, setTargetPath] = useState<string>('');
  const [transformationType, setTransformationType] =
    useState<TransformationType>('direct');
  const [logic, setLogic] = useState<string>('');
  const [reasoning, setReasoning] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaultSources = initialSourcePath
      ? [initialSourcePath]
      : sourceSchema[0]
        ? [sourceSchema[0].path]
        : [];
    const defaultTarget =
      initialTargetPath || targetSchema[0]?.path || '';
    const defaultType: TransformationType =
      defaultSources.length > 1 ? 'formula' : 'direct';

    setSelectedSources(defaultSources);
    setTargetPath(defaultTarget);
    setTransformationType(defaultType);
    setLogic(buildStarterExpression(defaultSources, defaultType));
    setReasoning('Manually authored mapping rule in Mapping Workspace.');
    setError(null);
  }, [open, initialTargetPath, initialSourcePath, sourceSchema, targetSchema]);

  if (!open) return null;

  const toggleSource = (path: string) => {
    setSelectedSources((prev) => {
      const next = prev.includes(path)
        ? prev.filter((p) => p !== path)
        : [...prev, path];
      const nextType =
        next.length > 1 && transformationType === 'direct'
          ? 'formula'
          : transformationType;
      setTransformationType(nextType);
      setLogic(buildStarterExpression(next, nextType));
      return next;
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!targetPath.trim()) {
      setError('Select a target field.');
      return;
    }
    if (transformationType !== 'default' && selectedSources.length === 0) {
      setError('Select at least one source field (or use Default type).');
      return;
    }
    if (!logic.trim()) {
      setError('Provide a transformation expression.');
      return;
    }

    const newRule: MappingRule = {
      id: `manual-map-${Date.now()}`,
      sourcePaths:
        selectedSources.length > 0 ? selectedSources : ['(constant default)'],
      targetPath,
      transformationType,
      transformationLogic: logic.trim(),
      confidence: 100,
      reasoning: reasoning.trim() || 'Manually authored mapping rule.',
      citations: ['Manual Workbench Rule'],
      status: 'needs_review',
    };
    onCreateRule(newRule);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add manual mapping rule"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Add Mapping Rule
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Target Field
            </label>
            <select
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {targetSchema.length === 0 ? (
                <option value="">No target fields parsed yet</option>
              ) : (
                targetSchema.map((field) => (
                  <option key={field.id} value={field.path}>
                    {field.path} ({field.type}
                    {field.required ? ', required' : ''})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Source Field(s) (select 1 or more for many-to-1)
              </label>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {selectedSources.length} selected
              </span>
            </div>
            <div className="mt-1.5 max-h-36 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {sourceSchema.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-500">
                  No source fields available.
                </div>
              ) : (
                sourceSchema.map((field) => {
                  const checked = selectedSources.includes(field.path);
                  return (
                    <label
                      key={field.id}
                      className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSource(field.path)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <span className="truncate font-mono text-slate-800">
                          {field.path}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {field.type}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Transform Type
              </label>
              <select
                value={transformationType}
                onChange={(e) => {
                  const nextType = e.target.value as TransformationType;
                  setTransformationType(nextType);
                  setLogic(buildStarterExpression(selectedSources, nextType));
                }}
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="direct">Direct</option>
                <option value="formula">Formula</option>
                <option value="lookup">Lookup</option>
                <option value="default">Default</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Transformation Logic
              </label>
              <input
                type="text"
                value={logic}
                onChange={(e) => setLogic(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Mapping Rationale
            </label>
            <input
              type="text"
              value={reasoning}
              onChange={(e) => setReasoning(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-red-700">{error}</p>}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Mapping Rule
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
