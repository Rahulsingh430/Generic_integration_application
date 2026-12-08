import type {
  IntegrationProject,
  MappingRule,
  SchemaField,
} from '../types/integration';
import { evaluateTransformationRule } from './expressionEvaluator';
import { schemaFieldsToSampleJson } from './schemaParser';

export interface ExportOptions {
  includeNeedsReview: boolean;
}

export interface SpecRow {
  sourcePath: string;
  targetPath: string;
  dataTypes: string;
  transformationType: string;
  transformationLogic: string;
  confidenceScore: string;
  citations: string;
  approvalStatus: string;
}

export interface TestRunResult {
  targetOutputJson: string;
  targetOutputObject: Record<string, unknown>;
  fieldErrors: Array<{ targetPath: string; error: string }>;
  rulesEvaluated: number;
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (
    safeStr.includes(',') ||
    safeStr.includes('"') ||
    safeStr.includes('\n') ||
    safeStr.includes('\r')
  ) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

export function getExportableMappings(
  project: IntegrationProject,
  options: ExportOptions
): MappingRule[] {
  return project.mappings.filter((rule) => {
    if (rule.status === 'approved') return true;
    if (options.includeNeedsReview && rule.status === 'needs_review') {
      return true;
    }
    return false;
  });
}

export function buildFunctionalSpecRows(
  project: IntegrationProject
): SpecRow[] {
  const sourceMap = new Map<string, SchemaField>();
  for (const f of project.sourceSchema) {
    sourceMap.set(f.path, f);
  }
  const targetMap = new Map<string, SchemaField>();
  for (const f of project.targetSchema) {
    targetMap.set(f.path, f);
  }

  return project.mappings.map((rule) => {
    const srcTypes = rule.sourcePaths.map(
      (p) => sourceMap.get(p)?.type ?? 'unknown'
    );
    const tgtType = targetMap.get(rule.targetPath)?.type ?? 'unknown';

    return {
      sourcePath: rule.sourcePaths.join(' + '),
      targetPath: rule.targetPath,
      dataTypes: `${srcTypes.join(' + ')} -> ${tgtType}`,
      transformationType: rule.transformationType,
      transformationLogic: rule.transformationLogic,
      confidenceScore: `${rule.confidence}%`,
      citations: rule.citations.join('; '),
      approvalStatus: rule.status,
    };
  });
}

export function generateMappingSpecCsv(project: IntegrationProject): string {
  const headers = [
    'Source Path',
    'Target Path',
    'Data Types',
    'Transformation Type',
    'Transformation Logic',
    'Confidence Score',
    'Citations',
    'Approval Status',
  ];

  const rows = buildFunctionalSpecRows(project);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.sourcePath,
        r.targetPath,
        r.dataTypes,
        r.transformationType,
        r.transformationLogic,
        r.confidenceScore,
        r.citations,
        r.approvalStatus,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return lines.join('\n');
}

function toJsonataExpression(rule: MappingRule): string {
  const raw = rule.transformationLogic.trim();

  // Direct .trim() -> $trim(path)
  const trimMatch = raw.match(/^([A-Za-z0-9_.\[\]'"]+)\.trim\(\)$/);
  if (trimMatch) {
    return `$trim(${trimMatch[1].replace(/\['([^']+)'\]/g, '."$1"')})`;
  }

  // $lookup({...}, path) -> valid JSONata $lookup({...}, path)
  if (raw.startsWith('$lookup(')) {
    return raw
      .replace(/'/g, '"')
      .replace(/\["([^"]+)"\]/g, '."$1"');
  }

  // Direct field path
  if (
    rule.transformationType === 'direct' &&
    /^[A-Za-z0-9_.\[\]'"]+$/.test(raw)
  ) {
    return raw.replace(/\['([^']+)'\]/g, '."$1"').replace(/'/g, '"');
  }

  // Simple JS template literal `prefix-${expr}` -> JSONata string concat
  if (raw.startsWith('`') && raw.endsWith('`') && !raw.includes('?')) {
    const inner = raw.slice(1, -1);
    const parts: string[] = [];
    let cursor = 0;
    const regex = /\$\{([^}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(inner)) !== null) {
      if (match.index > cursor) {
        parts.push(`"${inner.slice(cursor, match.index).replace(/"/g, '\\"')}"`);
      }
      const expr = match[1]
        .trim()
        .replace(/\.trim\(\)/g, '')
        .replace(/\.toLowerCase\(\)/g, '')
        .replace(/\.toUpperCase\(\)/g, '')
        .replace(/\['([^']+)'\]/g, '."$1"');
      parts.push(`$string(${expr})`);
      cursor = match.index + match[0].length;
    }
    if (cursor < inner.length) {
      parts.push(`"${inner.slice(cursor).replace(/"/g, '\\"')}"`);
    }
    if (parts.length > 0) {
      return parts.join(' & ');
    }
  }

  // General JS expression fallback formatted cleanly for JSONata
  return raw
    .replace(/\['([^']+)'\]/g, '."$1"')
    .replace(/Number\(([^)]+)\)/g, '$number($1)')
    .replace(/\.toUpperCase\(\)/g, ' ~> $uppercase()')
    .replace(/\.toLowerCase\(\)/g, ' ~> $lowercase()')
    .replace(/\.trim\(\)/g, ' ~> $trim()');
}

function setNestedObject<T>(
  root: Record<string, unknown>,
  dotPath: string,
  value: T
): void {
  const parts = dotPath.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let cursor = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i];
    if (
      !cursor[seg] ||
      typeof cursor[seg] !== 'object' ||
      Array.isArray(cursor[seg])
    ) {
      cursor[seg] = {};
    }
    cursor = cursor[seg] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1]] = value;
}

function renderJsonataObject(
  node: Record<string, unknown>,
  indentLevel = 1
): string {
  const pad = '  '.repeat(indentLevel);
  const closePad = '  '.repeat(indentLevel - 1);
  const entries = Object.entries(node);
  const lines = entries.map(([key, val]) => {
    const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
      ? `"${key}"`
      : `"${key}"`;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return `${pad}${safeKey}: ${renderJsonataObject(
        val as Record<string, unknown>,
        indentLevel + 1
      )}`;
    }
    return `${pad}${safeKey}: ${String(val)}`;
  });
  return `{\n${lines.join(',\n')}\n${closePad}}`;
}

export function generateJsonataExpression(
  project: IntegrationProject,
  options: ExportOptions
): string {
  const rules = getExportableMappings(project, options);
  if (rules.length === 0) {
    return `/*\n * No ${options.includeNeedsReview ? 'approved or reviewable' : 'approved'} mappings available yet for ${project.name}.\n * Approve mappings in 2. Mapping Workspace or enable "Include Needs Review".\n */\n{}`;
  }

  const tree: Record<string, unknown> = {};
  for (const rule of rules) {
    setNestedObject(tree, rule.targetPath, toJsonataExpression(rule));
  }

  const headerComment = [
    '/*',
    ` * JSONata Transformation Specification`,
    ` * Project: ${project.name}`,
    ` * Route: ${project.sourceSystemName} -> ${project.targetSystemName}`,
    ` * Rules Included: ${rules.length} (${options.includeNeedsReview ? 'Approved + Needs Review' : 'Approved only'})`,
    ' */',
  ].join('\n');

  return `${headerComment}\n${renderJsonataObject(tree, 1)}`;
}

export function generateJavaScriptMapper(
  project: IntegrationProject,
  options: ExportOptions
): string {
  const rules = getExportableMappings(project, options);
  if (rules.length === 0) {
    return [
      '/**',
      ` * Project: ${project.name}`,
      ' * No exportable mappings selected. Approve rules in Mapping Workspace first.',
      ' */',
      'export function transformPayload(input) {',
      '  return {};',
      '}',
    ].join('\n');
  }

  const rootKeys = Array.from(
    new Set(
      project.sourceSchema
        .map((f) => f.path.split('.')[0]?.replace(/\[\]$/, '') ?? '')
        .filter((k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k))
    )
  );

  const rootBindings = rootKeys.map((key) => {
    const hasChildren = project.sourceSchema.some((f) =>
      f.path.startsWith(`${key}.`)
    );
    return hasChildren
      ? `  const ${key} = input?.${key} ?? {};`
      : `  const ${key} = input?.${key};`;
  });

  const needsLookup = rules.some((r) =>
    r.transformationLogic.includes('$lookup')
  );
  const needsResolveRef = rules.some((r) =>
    r.transformationLogic.includes('$resolveRef')
  );

  const helperBlocks: string[] = [];
  if (needsLookup) {
    helperBlocks.push(
      [
        'function $lookup(map, key, fallback) {',
        '  if (!map || typeof map !== "object") return fallback ?? key;',
        '  const k = key == null ? "" : String(key);',
        '  return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : (fallback ?? k);',
        '}',
      ].join('\n')
    );
  }
  if (needsResolveRef) {
    helperBlocks.push(
      [
        'function $resolveRef(table, criteria) {',
        '  return criteria?.name ?? criteria?.id ?? "";',
        '}',
      ].join('\n')
    );
  }

  helperBlocks.push(
    [
      'function setPath(target, dotPath, value) {',
      '  const parts = dotPath.split(".").filter(Boolean);',
      '  let cursor = target;',
      '  for (let i = 0; i < parts.length - 1; i++) {',
      '    const key = parts[i];',
      '    if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {};',
      '    cursor = cursor[key];',
      '  }',
      '  if (parts.length > 0) cursor[parts[parts.length - 1]] = value;',
      '}',
    ].join('\n')
  );

  const ruleStatements = rules.map((rule) => {
    return [
      `  // ${rule.sourcePaths.join(' + ')} -> ${rule.targetPath} (${rule.status}, ${rule.confidence}% confidence)`,
      `  setPath(output, ${JSON.stringify(rule.targetPath)}, (${rule.transformationLogic}));`,
    ].join('\n');
  });

  return [
    '/**',
    ` * Executable Mapper — ${project.name}`,
    ` * Source: ${project.sourceSystemName}`,
    ` * Target: ${project.targetSystemName}`,
    ` * Included Rules: ${rules.length} (${options.includeNeedsReview ? 'Approved + Needs Review' : 'Approved only'})`,
    ' */',
    '',
    ...helperBlocks,
    '',
    'export function transformPayload(input) {',
    '  const source = input ?? {};',
    '  const $ = source;',
    ...rootBindings,
    '  const output = {};',
    '',
    ...ruleStatements,
    '',
    '  return output;',
    '}',
  ].join('\n');
}

export function buildSampleSourcePayload(project: IntegrationProject): string {
  const generated = schemaFieldsToSampleJson(project.sourceSchema);
  return generated || '{}';
}

export function runSampleIntegrationTest(
  project: IntegrationProject,
  sampleSourceJson: string,
  options: ExportOptions
): TestRunResult {
  const rules = getExportableMappings(project, options);
  const outputObj: Record<string, unknown> = {};
  const fieldErrors: Array<{ targetPath: string; error: string }> = [];

  for (const rule of rules) {
    const evalResult = evaluateTransformationRule(
      rule.transformationLogic,
      sampleSourceJson
    );
    if (!evalResult.ok) {
      fieldErrors.push({
        targetPath: rule.targetPath,
        error: evalResult.error ?? 'Evaluation failed',
      });
      setNestedObject(outputObj, rule.targetPath, null);
      continue;
    }

    let typedValue: unknown = evalResult.formattedOutput;
    if (evalResult.outputType === 'boolean') {
      typedValue = evalResult.formattedOutput === 'true';
    } else if (evalResult.outputType === 'number') {
      const n = Number(evalResult.formattedOutput);
      typedValue = Number.isNaN(n) ? evalResult.formattedOutput : n;
    } else if (evalResult.outputType === 'null') {
      typedValue = null;
    } else if (evalResult.outputType === 'undefined') {
      typedValue = undefined;
    } else if (
      evalResult.outputType === 'object' ||
      evalResult.outputType === 'array'
    ) {
      try {
        typedValue = JSON.parse(evalResult.formattedOutput);
      } catch {
        typedValue = evalResult.formattedOutput;
      }
    }

    setNestedObject(outputObj, rule.targetPath, typedValue);
  }

  return {
    targetOutputJson: JSON.stringify(outputObj, null, 2),
    targetOutputObject: outputObj,
    fieldErrors,
    rulesEvaluated: rules.length,
  };
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
