export interface RuleEvaluationResult {
  ok: boolean;
  formattedOutput: string;
  outputType: string;
  error?: string;
}

const VALID_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function evaluateTransformationRule(
  expression: string,
  sampleJsonText: string
): RuleEvaluationResult {
  const trimmedExpr = expression.trim();
  if (!trimmedExpr) {
    return {
      ok: false,
      formattedOutput: '',
      outputType: 'empty',
      error: 'Transformation logic is empty.',
    };
  }

  let sampleObj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(sampleJsonText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        formattedOutput: '',
        outputType: 'error',
        error: 'Sample payload must be a JSON object.',
      };
    }
    sampleObj = parsed as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      formattedOutput: '',
      outputType: 'error',
      error: `Invalid sample JSON: ${err instanceof Error ? err.message : 'Parse error'}`,
    };
  }

  const helpers: Record<string, unknown> = {
    $lookup: (
      map: Record<string, unknown>,
      key: unknown,
      fallback?: unknown
    ) => {
      if (!map || typeof map !== 'object') return fallback ?? key;
      const lookupKey = key === null || key === undefined ? '' : String(key);
      if (Object.prototype.hasOwnProperty.call(map, lookupKey)) {
        return map[lookupKey];
      }
      return fallback !== undefined ? fallback : `UNMAPPED(${lookupKey})`;
    },
    $resolveRef: (
      table: string,
      criteria: Record<string, unknown>,
      _options?: Record<string, unknown>
    ) => {
      const display =
        criteria && typeof criteria === 'object'
          ? criteria.name ?? criteria.id ?? JSON.stringify(criteria)
          : String(criteria);
      return `${String(display)} [resolved -> ${table}]`;
    },
    $trim: (val: unknown) =>
      val === null || val === undefined ? '' : String(val).trim(),
    $uppercase: (val: unknown) =>
      val === null || val === undefined ? '' : String(val).toUpperCase(),
    $lowercase: (val: unknown) =>
      val === null || val === undefined ? '' : String(val).toLowerCase(),
    $number: (val: unknown) => Number(val),
    $string: (val: unknown) =>
      val === null || val === undefined ? '' : String(val),
    $join: (arr: unknown, sep = ', ') =>
      Array.isArray(arr) ? arr.join(sep) : String(arr ?? ''),
    $now: () => new Date().toISOString(),
  };

  if (/\b(?:eval|Function)\s*\(/.test(trimmedExpr)) {
    return {
      ok: false,
      formattedOutput: '',
      outputType: 'error',
      error: 'Dynamic eval/Function calls are not permitted in mapping expressions.',
    };
  }

  const blockedNames = [
    'window',
    'document',
    'globalThis',
    'self',
    'fetch',
    'localStorage',
    'sessionStorage',
    'Function',
  ];

  const scopeEntries: Array<[string, unknown]> = [
    ...blockedNames.map((name): [string, unknown] => [name, undefined]),
    ['input', sampleObj],
    ['source', sampleObj],
    ['$', sampleObj],
    ...Object.entries(helpers),
  ];

  for (const [key, value] of Object.entries(sampleObj)) {
    if (VALID_IDENTIFIER.test(key) && !blockedNames.includes(key)) {
      scopeEntries.push([key, value]);
    }
  }

  const paramNames = scopeEntries.map(([name]) => name);
  const paramValues = scopeEntries.map(([, val]) => val);

  try {
    const fnBody = `"use strict"; return (${trimmedExpr});`;
    const evaluator = new Function(...paramNames, fnBody);
    const result = evaluator(...paramValues);

    if (result === undefined) {
      return {
        ok: true,
        formattedOutput: 'undefined',
        outputType: 'undefined',
      };
    }
    if (result === null) {
      return {
        ok: true,
        formattedOutput: 'null',
        outputType: 'null',
      };
    }
    if (typeof result === 'object') {
      return {
        ok: true,
        formattedOutput: JSON.stringify(result, null, 2),
        outputType: Array.isArray(result) ? 'array' : 'object',
      };
    }
    return {
      ok: true,
      formattedOutput: String(result),
      outputType: typeof result,
    };
  } catch (err) {
    return {
      ok: false,
      formattedOutput: '',
      outputType: 'error',
      error: err instanceof Error ? err.message : 'Expression evaluation failed.',
    };
  }
}
