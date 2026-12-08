import type {
  IntegrationProject,
  MappingRule,
  MappingStatus,
  RiskAlert,
  SchemaField,
  TransformationType,
} from '../types/integration';
import { analyzeIntegrationRisks } from '../utils/riskAnalyzer';
import { parseCsvRows } from '../utils/schemaParser';

export type AutoMapEngineMode = 'auto' | 'gemini' | 'heuristic';

export interface AiServerStatus {
  configured: boolean;
  model: string;
}

export interface AutoMapResult {
  mappings: MappingRule[];
  risks: RiskAlert[];
  engineUsed: 'gemini' | 'heuristic';
  modelLabel: string;
}

export class AiMapperError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'AiMapperError';
  }
}

export async function fetchAiServerStatus(): Promise<AiServerStatus> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) {
      return { configured: false, model: 'gemini-4-hydrogen' };
    }
    return (await res.json()) as AiServerStatus;
  } catch {
    return { configured: false, model: 'gemini-4-hydrogen' };
  }
}

export async function runLiveGeminiAutoMap(
  project: IntegrationProject
): Promise<AutoMapResult> {
  const response = await fetch('/api/ai/automap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceSystemName: project.sourceSystemName,
      targetSystemName: project.targetSystemName,
      sourceSchema: project.sourceSchema,
      targetSchema: project.targetSchema,
      historicalMappingsCsv: project.historicalMappingsCsv,
      smeNotes: project.smeNotes,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    code?: string;
    error?: string;
    mappings?: MappingRule[];
    risks?: RiskAlert[];
    model?: string;
  };

  if (!response.ok) {
    throw new AiMapperError(
      data.code ?? 'UPSTREAM_ERROR',
      data.error ?? `AI Auto-Map failed with status ${response.status}.`
    );
  }

  const mappings = Array.isArray(data.mappings) ? data.mappings : [];
  const mergedRisks = analyzeIntegrationRisks(
    { ...project, mappings },
    Array.isArray(data.risks) ? data.risks : []
  );

  return {
    mappings,
    risks: mergedRisks,
    engineUsed: 'gemini',
    modelLabel: data.model ?? 'gemini-4-hydrogen',
  };
}

// --- Smart Local Heuristic / Fuzzy-Matching Engine ---

const SYNONYM_GROUPS: string[][] = [
  ['id', 'external', 'key', 'identifier', 'matnr', 'number', 'code', 'accountid', 'u_external_id'],
  ['name', 'company', 'companyname', 'title', 'label', 'supplier', 'vendor'],
  ['description', 'desc', 'short_description', 'productdescription', 'summary'],
  ['unit', 'uom', 'baseunit', 'u_unit_of_measure', 'measure'],
  ['weight', 'netweight', 'mass'],
  ['status', 'state', 'active', 'crossplantstatus', 'is_active'],
  ['currency', 'curr', 'fx'],
  ['total', 'amount', 'cost', 'revenue', 'annualrevenue', 'total_cost', 'total-with-tax'],
  ['date', 'time', 'timestamp', 'created', 'updated', 'ordered', 'lastchange', 'lastchangedatetime', 'updatedat', 'last_synced'],
  ['location', 'city', 'address', 'ship'],
  ['type', 'class', 'sys_class_name', 'producttype', 'category'],
];

function tokenizeField(raw: string): string[] {
  const leaf = raw.split('.').pop() ?? raw;
  const cleaned = leaf
    .replace(/^(u_|sys_|c_|x_)/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-\[\]]+/g, ' ')
    .toLowerCase();
  return cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);
}

function areSynonyms(a: string, b: string): boolean {
  if (a === b) return true;
  return SYNONYM_GROUPS.some((group) => group.includes(a) && group.includes(b));
}

function buildJsAccessor(path: string): string {
  const parts = path.replace(/\[\]/g, '[0]').split('.');
  return parts
    .map((part, idx) => {
      if (idx === 0) return part;
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(part)) return `.${part}`;
      return `['${part.replace(/'/g, "\\'")}']`;
    })
    .join('');
}

function computeFieldSimilarity(src: SchemaField, tgt: SchemaField): number {
  const srcTokens = tokenizeField(src.path);
  const tgtTokens = tokenizeField(tgt.path);
  if (srcTokens.length === 0 || tgtTokens.length === 0) return 0;

  let exactMatches = 0;
  let synonymMatches = 0;

  for (const tTok of tgtTokens) {
    if (srcTokens.includes(tTok)) {
      exactMatches++;
    } else if (srcTokens.some((sTok) => areSynonyms(sTok, tTok))) {
      synonymMatches++;
    } else if (
      srcTokens.some(
        (sTok) =>
          (sTok.length >= 4 && tTok.includes(sTok)) ||
          (tTok.length >= 4 && sTok.includes(tTok))
      )
    ) {
      synonymMatches += 0.7;
    }
  }

  const maxLen = Math.max(srcTokens.length, tgtTokens.length);
  const tokenScore = (exactMatches + synonymMatches * 0.75) / maxLen;
  const typeBonus = src.type === tgt.type ? 0.12 : 0;
  return Math.min(1, tokenScore * 0.88 + typeBonus);
}

interface CsvHistoryMatch {
  sourceHint: string;
  ruleNote: string;
  rowLabel: string;
}

function findCsvHistoryMatch(
  targetField: SchemaField,
  csvText: string
): CsvHistoryMatch | null {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return null;

  const headers = rows[0].map((h) => h.toLowerCase());
  const srcCol = headers.findIndex((h) => h.includes('source_field') || h === 'source');
  const tgtCol = headers.findIndex((h) => h.includes('target_field') || h === 'target');
  const noteCol = headers.findIndex(
    (h) => h.includes('rule') || h.includes('logic') || h.includes('note')
  );
  const tgtLeaf = targetField.name.toLowerCase();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rowTarget = (tgtCol !== -1 ? row[tgtCol] : row[1] ?? '').toLowerCase();
    if (
      rowTarget === tgtLeaf ||
      rowTarget === targetField.path.toLowerCase() ||
      rowTarget.endsWith(`.${tgtLeaf}`)
    ) {
      return {
        sourceHint: srcCol !== -1 ? row[srcCol] ?? '' : row[0] ?? '',
        ruleNote: noteCol !== -1 ? row[noteCol] ?? '' : '',
        rowLabel: `Historical CSV Row ${i}`,
      };
    }
  }
  return null;
}

function findSmeRuleMatches(
  targetField: SchemaField,
  sourceFields: SchemaField[],
  smeNotes: string
): string[] {
  if (!smeNotes.trim()) return [];
  const lines = smeNotes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tokens = [
    ...tokenizeField(targetField.path),
    ...sourceFields.flatMap((sf) => tokenizeField(sf.path)),
  ].filter((t) => t.length > 2);

  return lines
    .filter((line) => {
      const lower = line.toLowerCase();
      return tokens.some((tok) => lower.includes(tok));
    })
    .slice(0, 2);
}

export function runLocalHeuristicAutoMap(
  project: IntegrationProject
): AutoMapResult {
  const mappings: MappingRule[] = [];
  const smeLower = project.smeNotes.toLowerCase();

  for (let idx = 0; idx < project.targetSchema.length; idx++) {
    const tgt = project.targetSchema[idx];
    const csvMatch = findCsvHistoryMatch(tgt, project.historicalMappingsCsv);

    // Score all source fields
    const scored = project.sourceSchema
      .map((src) => {
        let score = computeFieldSimilarity(src, tgt);
        if (
          csvMatch &&
          csvMatch.sourceHint
            .toLowerCase()
            .includes(src.name.toLowerCase())
        ) {
          score = Math.max(score, 0.92);
        }
        return { src, score };
      })
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    if (!best || best.score < 0.25) {
      continue;
    }

    const selectedSources: SchemaField[] = [best.src];
    // Support many-to-1 composition heuristics (e.g. weight + weightUnit, currency + total)
    if (
      tgt.name.toLowerCase().includes('weight') &&
      best.src.name.toLowerCase().includes('weight')
    ) {
      const unitField = project.sourceSchema.find((s) =>
        /weight.*unit/i.test(s.name)
      );
      if (unitField && unitField.path !== best.src.path) {
        selectedSources.push(unitField);
      }
    } else if (
      tgt.name.toLowerCase().includes('total_cost') &&
      project.sourceSchema.some((s) => /currency/i.test(s.path))
    ) {
      const currField = project.sourceSchema.find((s) =>
        /currency/i.test(s.path)
      );
      if (currField && currField.path !== best.src.path) {
        selectedSources.unshift(currField);
      }
    }

    const smeMatches = findSmeRuleMatches(
      tgt,
      selectedSources,
      project.smeNotes
    );

    const citations: string[] = [];
    if (csvMatch) {
      citations.push(
        `${csvMatch.rowLabel}${csvMatch.ruleNote ? ` (${csvMatch.ruleNote.slice(0, 60)})` : ''}`
      );
    }
    if (smeMatches.length > 0) {
      citations.push(`SME Rule: ${smeMatches[0].slice(0, 75)}`);
    }

    let transformationType: TransformationType = 'direct';
    const primaryAcc = buildJsAccessor(selectedSources[0].path);
    let transformationLogic = primaryAcc;
    let reasoning = `Heuristic token match between ${selectedSources
      .map((s) => s.path)
      .join(' + ')} and ${tgt.path}.`;

    const isEnumField =
      /unit|uom|status|class|vendor|currency/i.test(tgt.name) &&
      (smeMatches.length > 0 || smeLower.includes('lookup'));

    if (selectedSources.length > 1) {
      transformationType = 'formula';
      const accA = buildJsAccessor(selectedSources[0].path);
      const accB = buildJsAccessor(selectedSources[1].path);
      if (/weight/i.test(tgt.name)) {
        transformationLogic = `${accA} && Number(${accA}) > 0 ? \`\${Number(${accA}).toFixed(2)} \${(${accB} || 'kg').toLowerCase()}\` : ''`;
        reasoning = `Combines numeric weight and unit into formatted string for ${tgt.path}.`;
      } else {
        transformationLogic = `\`\${${accA}};\${Number(${accB}).toFixed(2)}\``;
        reasoning = `Combines ${selectedSources[0].name} and ${selectedSources[1].name} into composite target format.`;
      }
    } else if (isEnumField && tgt.type === 'string') {
      transformationType = 'lookup';
      if (/unit|uom/i.test(tgt.name)) {
        transformationLogic = `$lookup({'ST': 'Each', 'EA': 'Each', 'PC': 'Each', 'BX': 'Box', 'KG': 'Kilogram'}, ${primaryAcc})`;
        reasoning = `Applies UOM lookup translation inferred from SME notes / field semantics.`;
      } else if (/status/i.test(tgt.name)) {
        transformationLogic = `$lookup({'draft': 'requested', 'pending_approval': 'requested', 'issued': 'ordered', 'soft_closed': 'received', 'cancelled': 'canceled'}, ${primaryAcc})`;
        reasoning = `Maps source lifecycle status codes to target choice list.`;
      } else {
        transformationLogic = `$lookup({}, ${primaryAcc}, ${primaryAcc})`;
        reasoning = `Picklist/reference lookup flagged by SME domain keywords.`;
      }
    } else if (best.src.type !== tgt.type) {
      transformationType = 'formula';
      if (tgt.type === 'boolean') {
        transformationLogic = `Boolean(${primaryAcc}) && !['01', '02', 'CLOSED', 'false'].includes(String(${primaryAcc}))`;
        reasoning = `Converts ${best.src.type} source value into strict boolean target.`;
      } else if (tgt.type === 'date') {
        transformationLogic = `String(${primaryAcc}).replace('T', ' ').replace('Z', '')`;
        reasoning = `Normalizes date/timestamp formatting for ${tgt.path}.`;
      } else if (tgt.type === 'decimal') {
        transformationLogic = `Number(${primaryAcc})`;
        reasoning = `Coerces source ${best.src.type} to numeric decimal.`;
      } else {
        transformationLogic = `String(${primaryAcc} ?? '').trim()`;
        reasoning = `Converts ${best.src.type} to trimmed string.`;
      }
    } else if (best.src.type === 'date' && tgt.type === 'date') {
      transformationType = 'formula';
      transformationLogic = `String(${primaryAcc}).replace('T', ' ').replace('Z', '')`;
      reasoning = `Normalizes ISO timestamp string for target date column.`;
    } else if (best.src.type === 'string') {
      transformationLogic = `${primaryAcc}.trim()`;
    }

    let confidence = Math.round(best.score * 96);
    if (csvMatch) confidence = Math.min(99, confidence + 6);
    if (smeMatches.length > 0 && transformationType === 'lookup') {
      confidence = Math.min(93, confidence);
    }
    confidence = Math.max(52, Math.min(99, confidence));

    let status: MappingStatus = 'needs_review';
    if (confidence >= 94 && transformationType === 'direct') {
      status = 'approved';
    } else if (confidence < 70) {
      status = 'conflict';
    }

    mappings.push({
      id: `heur-map-${Date.now()}-${idx}`,
      sourcePaths: selectedSources.map((s) => s.path),
      targetPath: tgt.path,
      transformationType,
      transformationLogic,
      confidence,
      reasoning,
      citations:
        citations.length > 0 ? citations : ['Local Fuzzy Field Matcher'],
      status,
    });
  }

  const risks = analyzeIntegrationRisks({ ...project, mappings });

  return {
    mappings,
    risks,
    engineUsed: 'heuristic',
    modelLabel: 'Local Heuristic Engine',
  };
}
