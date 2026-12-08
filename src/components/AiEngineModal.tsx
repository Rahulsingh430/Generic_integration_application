import { CheckCircle2, Cpu, Info, Sparkles, X } from 'lucide-react';
import type { AiServerStatus, AutoMapEngineMode } from '../services/aiMapper';

interface AiEngineModalProps {
  open: boolean;
  serverStatus: AiServerStatus;
  engineMode: AutoMapEngineMode;
  onSelectEngineMode: (mode: AutoMapEngineMode) => void;
  onClose: () => void;
}

export function AiEngineModal({
  open,
  serverStatus,
  engineMode,
  onSelectEngineMode,
  onClose,
}: AiEngineModalProps) {
  if (!open) return null;

  const modes: {
    id: AutoMapEngineMode;
    title: string;
    description: string;
  }[] = [
    {
      id: 'auto',
      title: 'Auto (Recommended)',
      description:
        'Uses Live Gemini via the server proxy when GEMINI_API_KEY is configured in Settings > Secrets, and switches cleanly to Local Heuristic when offline.',
    },
    {
      id: 'gemini',
      title: `Live Gemini (${serverStatus.model})`,
      description:
        'Sends Source Schema, Target Schema, Historical CSV, and SME Notes to the server-side Gemini endpoint for structured JSON mapping and citations.',
    },
    {
      id: 'heuristic',
      title: 'Local Heuristic Engine (Offline)',
      description:
        'Runs deterministic fuzzy field matching, Historical CSV lookups, and SME keyword rules directly in your browser without external API calls.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Auto-Map Engine Settings"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              AI Auto-Map Engine Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close engine settings"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div className="flex items-center gap-2 font-medium text-slate-900">
              {serverStatus.configured ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    Server Gemini API key detected (Settings &gt; Secrets)
                  </span>
                </>
              ) : (
                <>
                  <Info className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    No server GEMINI_API_KEY configured in Settings &gt; Secrets
                  </span>
                </>
              )}
            </div>
            <p className="mt-1.5 text-slate-600 leading-relaxed">
              {serverStatus.configured
                ? `Live requests run server-side through /api/ai/automap using ${serverStatus.model}.`
                : 'Add GEMINI_API_KEY in AI Studio Settings > Secrets for live Gemini generation, or use the offline Local Heuristic Engine.'}
            </p>
          </div>

          <fieldset className="space-y-2.5">
            <legend className="text-xs font-medium text-slate-700">
              Execution Mode
            </legend>
            {modes.map((mode) => {
              const selected = engineMode === mode.id;
              return (
                <label
                  key={mode.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="engineMode"
                    value={mode.id}
                    checked={selected}
                    onChange={() => onSelectEngineMode(mode.id)}
                    className="mt-0.5 h-4 w-4 text-blue-600"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      {mode.id === 'heuristic' ? (
                        <Cpu className="h-3.5 w-3.5 text-slate-500" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                      )}
                      <span>{mode.title}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {mode.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </fieldset>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
