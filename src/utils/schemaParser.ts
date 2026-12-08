import type { SchemaField, SchemaFieldType } from '../types/integration';

export type DetectedSpecFormat =
  | 'openapi'
  | 'json-schema'
  | 'json'
  | 'yaml'
  | 'csv';

export interface ParseSchemaResult {
  fields: SchemaField[];
  formatDetected: DetectedSpecFormat;
  warnings: string[];
}

const ISO_DATE_REGEX =
  /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function slugifyId(prefix: string, path: string, index: number): string {
  const clean = path
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}-${clean || 'field'}-${index}`;
}

function inferPrimitiveType(value: unknown): SchemaFieldType {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'decimal';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed !== '' && ISO_DATE_REGEX.test(trimmed)) {
      return 'date';
    }
    return 'string';
  }
  if (Array.isArray(value)) return 'array';
  if (value !== null && typeof value === 'object') return 'object';
  return 'string';
}

function formatSampleValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    const serialized = JSON.stringify(value);
    return serialized.length > 120
      ? `${serialized.slice(0, 117)}...`
      : serialized;
  } catch {
    return String(value);
  }
}

function mapJsonSchemaType(
  rawType: unknown,
  format: unknown
): SchemaFieldType {
  const typeStr = Array.isArray(rawType)
    ? String(rawType.find((t) => t !== 'null') ?? 'string')
    : String(rawType ?? 'string').toLowerCase();
  const fmt = typeof format === 'string' ? format.toLowerCase() : '';

  if (typeStr === 'boolean') return 'boolean';
  if (typeStr === 'number' || typeStr === 'integer' || typeStr === 'decimal') {
    return 'decimal';
  }
  if (typeStr === 'array') return 'array';
  if (typeStr === 'object') return 'object';
  if (
    typeStr === 'string' &&
    (fmt === 'date' || fmt === 'date-time' || fmt === 'datetime')
  ) {
    return 'date';
  }
  return 'string';
}

function defaultSampleForType(
  type: SchemaFieldType,
  fieldName: string,
  enumValues?: unknown[]
): string {
  if (enumValues && enumValues.length > 0) {
    return String(enumValues[0]);
  }
  switch (type) {
    case 'decimal':
      return '100.00';
    case 'boolean':
      return 'true';
    case 'date':
      return '2026-12-01T00:00:00Z';
    case 'array':
      return '[]';
    case 'object':
      return '{}';
    default:
      return `sample_${fieldName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  }
}

function resolveRef(
  node: Record<string, unknown>,
  rootDoc: Record<string, unknown>,
  visited: Set<string>
): Record<string, unknown> {
  const ref = node.$ref;
  if (typeof ref !== 'string' || !ref.startsWith('#/')) {
    return node;
  }
  if (visited.has(ref)) {
    return {};
  }
  visited.add(ref);
  const pointerParts = ref
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));

  let current: unknown = rootDoc;
  for (const part of pointerParts) {
    if (
      current &&
      typeof current === 'object' &&
      !Array.isArray(current) &&
      part in (current as Record<string, unknown>)
    ) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return node;
    }
  }
  if (current && typeof current === 'object' && !Array.isArray(current)) {
    return resolveRef(current as Record<string, unknown>, rootDoc, visited);
  }
  return node;
}

function extractFromJsonSchemaObject(
  schemaNode: Record<string, unknown>,
  rootDoc: Record<string, unknown>,
  prefix: string,
  idPrefix: string,
  fields: SchemaField[],
  visitedRefs: Set<string>
): void {
  const resolved = resolveRef(schemaNode, rootDoc, new Set(visitedRefs));
  const properties =
    resolved.properties &&
    typeof resolved.properties === 'object' &&
    !Array.isArray(resolved.properties)
      ? (resolved.properties as Record<string, unknown>)
      : null;

  if (!properties) return;

  const requiredSet = new Set(
    Array.isArray(resolved.required)
      ? resolved.required.filter((item): item is string => typeof item === 'string')
      : []
  );

  for (const [propName, propVal] of Object.entries(properties)) {
    if (!propVal || typeof propVal !== 'object' || Array.isArray(propVal)) {
      continue;
    }
    const rawProp = propVal as Record<string, unknown>;
    const prop = resolveRef(rawProp, rootDoc, new Set(visitedRefs));
    const path = prefix ? `${prefix}.${propName}` : propName;
    const inferredType = mapJsonSchemaType(
      prop.type ?? (prop.properties ? 'object' : 'string'),
      prop.format
    );

    const hasNestedObject =
      inferredType === 'object' &&
      prop.properties &&
      typeof prop.properties === 'object';

    const itemsNode =
      inferredType === 'array' &&
      prop.items &&
      typeof prop.items === 'object' &&
      !Array.isArray(prop.items)
        ? resolveRef(
            prop.items as Record<string, unknown>,
            rootDoc,
            new Set(visitedRefs)
          )
        : null;

    if (hasNestedObject) {
      extractFromJsonSchemaObject(
        prop,
        rootDoc,
        path,
        idPrefix,
        fields,
        visitedRefs
      );
      continue;
    }

    const enumList = Array.isArray(prop.enum) ? prop.enum : undefined;
    const rawExample = prop.example ?? prop.default;
    const sampleValue =
      rawExample !== undefined
        ? formatSampleValue(rawExample)
        : defaultSampleForType(inferredType, propName, enumList);

    const descParts: string[] = [];
    if (typeof prop.description === 'string' && prop.description.trim()) {
      descParts.push(prop.description.trim());
    } else if (typeof prop.title === 'string' && prop.title.trim()) {
      descParts.push(prop.title.trim());
    } else {
      descParts.push(`Extracted ${inferredType} field from schema property ${propName}.`);
    }
    if (enumList && enumList.length > 0) {
      descParts.push(`Allowed: ${enumList.map(String).join(', ')}.`);
    }

    fields.push({
      id: slugifyId(idPrefix, path, fields.length),
      path,
      name: propName,
      type: inferredType,
      required: requiredSet.has(propName),
      sampleValue,
      description: descParts.join(' '),
    });

    if (itemsNode && itemsNode.properties) {
      extractFromJsonSchemaObject(
        itemsNode,
        rootDoc,
        `${path}[]`,
        idPrefix,
        fields,
        visitedRefs
      );
    }
  }
}

function isOpenApiDocument(doc: Record<string, unknown>): boolean {
  return (
    typeof doc.openapi === 'string' ||
    typeof doc.swagger === 'string' ||
    Boolean(doc.components && typeof doc.components === 'object') ||
    Boolean(doc.definitions && typeof doc.definitions === 'object') ||
    Boolean(doc.paths && typeof doc.paths === 'object')
  );
}

function extractFromOpenApi(
  doc: Record<string, unknown>,
  idPrefix: string
): SchemaField[] {
  const fields: SchemaField[] = [];
  const components = doc.components as Record<string, unknown> | undefined;
  const schemas =
    (components?.schemas as Record<string, unknown> | undefined) ??
    (doc.definitions as Record<string, unknown> | undefined);

  if (schemas && typeof schemas === 'object' && !Array.isArray(schemas)) {
    const entries = Object.entries(schemas);
    for (const [schemaName, schemaBody] of entries) {
      if (schemaBody && typeof schemaBody === 'object' && !Array.isArray(schemaBody)) {
        extractFromJsonSchemaObject(
          schemaBody as Record<string, unknown>,
          doc,
          schemaName,
          idPrefix,
          fields,
          new Set()
        );
      }
    }
  }

  if (fields.length === 0 && doc.paths && typeof doc.paths === 'object') {
    const pathsObj = doc.paths as Record<string, unknown>;
    for (const pathVal of Object.values(pathsObj)) {
      if (!pathVal || typeof pathVal !== 'object') continue;
      for (const opVal of Object.values(pathVal as Record<string, unknown>)) {
        if (!opVal || typeof opVal !== 'object') continue;
        const op = opVal as Record<string, unknown>;
        const reqBody = op.requestBody as Record<string, unknown> | undefined;
        const content = reqBody?.content as Record<string, unknown> | undefined;
        const appJson = content?.['application/json'] as Record<string, unknown> | undefined;
        if (appJson?.schema && typeof appJson.schema === 'object') {
          extractFromJsonSchemaObject(
            appJson.schema as Record<string, unknown>,
            doc,
            'RequestBody',
            idPrefix,
            fields,
            new Set()
          );
        }
      }
    }
  }

  return fields;
}

function extractFromSampleValue(
  node: unknown,
  prefix: string,
  idPrefix: string,
  fields: SchemaField[]
): void {
  if (Array.isArray(node)) {
    if (node.length === 0) {
      if (prefix) {
        const name = prefix.split('.').pop() || prefix;
        fields.push({
          id: slugifyId(idPrefix, prefix, fields.length),
          path: prefix,
          name,
          type: 'array',
          required: false,
          sampleValue: '[]',
          description: `Array field ${prefix} extracted from sample payload.`,
        });
      }
      return;
    }

    const firstItem = node[0];
    if (firstItem && typeof firstItem === 'object' && !Array.isArray(firstItem)) {
      if (prefix) {
        const name = prefix.split('.').pop() || prefix;
        fields.push({
          id: slugifyId(idPrefix, prefix, fields.length),
          path: prefix,
          name,
          type: 'array',
          required: true,
          sampleValue: formatSampleValue(node),
          description: `Collection of ${name} items (${node.length} sample item${node.length > 1 ? 's' : ''}).`,
        });
        extractFromSampleValue(firstItem, `${prefix}[]`, idPrefix, fields);
      } else {
        extractFromSampleValue(firstItem, '', idPrefix, fields);
      }
    } else if (prefix) {
      const name = prefix.split('.').pop() || prefix;
      fields.push({
        id: slugifyId(idPrefix, prefix, fields.length),
        path: prefix,
        name,
        type: 'array',
        required: true,
        sampleValue: formatSampleValue(node),
        description: `Array of ${typeof firstItem} values.`,
      });
    }
    return;
  }

  if (node !== null && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const entries = Object.entries(obj);
    if (entries.length === 0 && prefix) {
      const name = prefix.split('.').pop() || prefix;
      fields.push({
        id: slugifyId(idPrefix, prefix, fields.length),
        path: prefix,
        name,
        type: 'object',
        required: false,
        sampleValue: '{}',
        description: `Object container ${prefix}.`,
      });
      return;
    }

    for (const [key, value] of entries) {
      const nextPath = prefix ? `${prefix}.${key}` : key;
      if (Array.isArray(value)) {
        extractFromSampleValue(value, nextPath, idPrefix, fields);
      } else if (value !== null && typeof value === 'object') {
        extractFromSampleValue(value, nextPath, idPrefix, fields);
      } else {
        const inferredType = inferPrimitiveType(value);
        fields.push({
          id: slugifyId(idPrefix, nextPath, fields.length),
          path: nextPath,
          name: key,
          type: inferredType,
          required: value !== null && value !== undefined && value !== '',
          sampleValue: formatSampleValue(value),
          description: `Inferred ${inferredType} field from payload key "${key}".`,
        });
      }
    }
  }
}

function parseYamlScalar(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'null' || trimmed === '~') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => parseYamlScalar(item));
  }
  return trimmed;
}

function stripYamlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) {
      if (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t') {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function parseSimpleYaml(input: string): unknown {
  const rawLines = input.split(/\r?\n/);
  interface YamlLine {
    indent: number;
    content: string;
  }
  const lines: YamlLine[] = [];
  for (const raw of rawLines) {
    const withoutComment = stripYamlComment(raw);
    if (!withoutComment.trim() || withoutComment.trim() === '---') continue;
    const indentMatch = withoutComment.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;
    lines.push({ indent, content: withoutComment.trim() });
  }
  if (lines.length === 0) return {};

  let index = 0;

  function parseBlock(minIndent: number): unknown {
    if (index >= lines.length) return {};
    const isList = lines[index].content.startsWith('-');
    if (isList) {
      const arr: unknown[] = [];
      const listIndent = lines[index].indent;
      while (index < lines.length && lines[index].indent === listIndent && lines[index].content.startsWith('-')) {
        const afterDash = lines[index].content.slice(1).trim();
        index++;
        if (!afterDash) {
          if (index < lines.length && lines[index].indent > listIndent) {
            arr.push(parseBlock(lines[index].indent));
          } else {
            arr.push(null);
          }
        } else {
          const colonIdx = afterDash.indexOf(':');
          if (colonIdx > 0 && (afterDash[colonIdx + 1] === ' ' || colonIdx === afterDash.length - 1)) {
            const k = afterDash.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
            const vRaw = afterDash.slice(colonIdx + 1).trim();
            const obj: Record<string, unknown> = {};
            if (vRaw) {
              obj[k] = parseYamlScalar(vRaw);
            } else if (index < lines.length && lines[index].indent > listIndent + 1) {
              obj[k] = parseBlock(lines[index].indent);
            } else {
              obj[k] = null;
            }
            if (index < lines.length && lines[index].indent > listIndent && !lines[index].content.startsWith('-')) {
              const extra = parseBlock(lines[index].indent);
              if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
                Object.assign(obj, extra);
              }
            }
            arr.push(obj);
          } else {
            arr.push(parseYamlScalar(afterDash));
          }
        }
      }
      return arr;
    }

    const obj: Record<string, unknown> = {};
    while (index < lines.length && lines[index].indent >= minIndent) {
      if (lines[index].indent > minIndent) {
        // Skip unexpected deeper lines gracefully
        index++;
        continue;
      }
      const line = lines[index].content;
      if (line.startsWith('-')) break;
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) {
        index++;
        continue;
      }
      const key = line.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
      const valRaw = line.slice(colonIdx + 1).trim();
      index++;
      if (valRaw) {
        obj[key] = parseYamlScalar(valRaw);
      } else if (index < lines.length && lines[index].indent > minIndent) {
        obj[key] = parseBlock(lines[index].indent);
      } else {
        obj[key] = {};
      }
    }
    return obj;
  }

  return parseBlock(lines[0].indent);
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  const text = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (char === '\n' && !inQuotes) {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += char;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function normalizeSchemaType(raw: string): SchemaFieldType {
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'number' || lowered === 'integer' || lowered === 'float' || lowered === 'decimal') {
    return 'decimal';
  }
  if (lowered === 'bool' || lowered === 'boolean') return 'boolean';
  if (lowered === 'date' || lowered === 'datetime' || lowered === 'timestamp') return 'date';
  if (lowered === 'object' || lowered === 'record') return 'object';
  if (lowered === 'array' || lowered === 'list') return 'array';
  return 'string';
}

function extractFromCsv(csvText: string, idPrefix: string): SchemaField[] {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const pathIdx = headers.findIndex((h) =>
    ['path', 'field', 'field_path', 'fieldname', 'column', 'name'].includes(h)
  );
  const typeIdx = headers.findIndex((h) =>
    ['type', 'data_type', 'datatype'].includes(h)
  );

  // Dictionary-style CSV (each row defines a schema field)
  if (pathIdx !== -1 && (typeIdx !== -1 || headers.includes('description'))) {
    const reqIdx = headers.findIndex((h) => ['required', 'mandatory', 'nullable'].includes(h));
    const sampleIdx = headers.findIndex((h) => ['sample', 'samplevalue', 'sample_value', 'example'].includes(h));
    const descIdx = headers.findIndex((h) => ['description', 'desc', 'notes', 'rule'].includes(h));
    const nameIdx = headers.findIndex((h) => h === 'name');

    return rows.slice(1).map((row, idx) => {
      const path = row[pathIdx] || `field_${idx + 1}`;
      const name = (nameIdx !== -1 && row[nameIdx]) || path.split('.').pop() || path;
      const type = typeIdx !== -1 && row[typeIdx]
        ? normalizeSchemaType(row[typeIdx])
        : 'string';
      const reqRaw = reqIdx !== -1 ? (row[reqIdx] || '').toLowerCase() : '';
      const required = ['true', 'yes', '1', 'y', 'required'].includes(reqRaw);
      const sampleValue = sampleIdx !== -1 ? row[sampleIdx] || '' : '';
      const description =
        (descIdx !== -1 && row[descIdx]) ||
        `Imported from CSV schema definition (${path}).`;

      return {
        id: slugifyId(idPrefix, path, idx),
        path,
        name,
        type,
        required,
        sampleValue,
        description,
      };
    });
  }

  // Sample dataset CSV (row 0 = column headers, row 1 = sample row)
  const sampleRow = rows[1] ?? [];
  return rows[0].map((colName, idx) => {
    const sampleRaw = sampleRow[idx] ?? '';
    let inferredType: SchemaFieldType = 'string';
    if (sampleRaw === 'true' || sampleRaw === 'false') {
      inferredType = 'boolean';
    } else if (/^-?\d+(?:\.\d+)?$/.test(sampleRaw)) {
      inferredType = 'decimal';
    } else if (ISO_DATE_REGEX.test(sampleRaw)) {
      inferredType = 'date';
    }

    return {
      id: slugifyId(idPrefix, colName, idx),
      path: colName,
      name: colName.split('.').pop() || colName,
      type: inferredType,
      required: sampleRaw !== '',
      sampleValue: sampleRaw,
      description: `Column "${colName}" inferred from CSV header.`,
    };
  });
}

export function parseSchemaInput(
  rawInput: string,
  options?: { idPrefix?: string; filenameHint?: string }
): ParseSchemaResult {
  const trimmed = rawInput.trim();
  const idPrefix = options?.idPrefix ?? 'field';
  const hint = options?.filenameHint?.toLowerCase() ?? '';
  const warnings: string[] = [];

  if (!trimmed) {
    throw new Error('Paste a JSON, OpenAPI, YAML, or CSV payload before parsing.');
  }

  const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[');
  const looksLikeCsv =
    hint.endsWith('.csv') ||
    (!looksLikeJson &&
      trimmed.includes('\n') &&
      trimmed.split('\n')[0].includes(',') &&
      !trimmed.split('\n')[0].includes(':'));

  if (looksLikeCsv) {
    const fields = extractFromCsv(trimmed, idPrefix);
    if (fields.length === 0) {
      throw new Error('No columns or field rows were found in the CSV input.');
    }
    return { fields, formatDetected: 'csv', warnings };
  }

  let parsedDoc: unknown = null;
  let formatDetected: DetectedSpecFormat = 'json';

  if (looksLikeJson) {
    try {
      parsedDoc = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(
        `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`
      );
    }
  } else {
    parsedDoc = parseSimpleYaml(trimmed);
    formatDetected = 'yaml';
  }

  if (
    parsedDoc &&
    typeof parsedDoc === 'object' &&
    !Array.isArray(parsedDoc)
  ) {
    const obj = parsedDoc as Record<string, unknown>;
    if (isOpenApiDocument(obj)) {
      const fields = extractFromOpenApi(obj, idPrefix);
      if (fields.length === 0) {
        throw new Error(
          'OpenAPI structure detected, but no schema properties were found under components.schemas, definitions, or paths.'
        );
      }
      return { fields, formatDetected: 'openapi', warnings };
    }

    if (
      obj.properties &&
      typeof obj.properties === 'object' &&
      !Array.isArray(obj.properties)
    ) {
      const fields: SchemaField[] = [];
      extractFromJsonSchemaObject(
        obj,
        obj,
        typeof obj.title === 'string' ? obj.title : '',
        idPrefix,
        fields,
        new Set()
      );
      if (fields.length > 0) {
        return { fields, formatDetected: 'json-schema', warnings };
      }
    }
  }

  const fields: SchemaField[] = [];
  extractFromSampleValue(parsedDoc, '', idPrefix, fields);

  if (fields.length === 0) {
    throw new Error(
      'Unable to extract any schema fields. Provide a JSON object, OpenAPI schema, YAML map, or CSV header.'
    );
  }

  return { fields, formatDetected, warnings };
}

export function schemaFieldsToSampleJson(fields: SchemaField[]): string {
  if (fields.length === 0) return '';
  const root: Record<string, unknown> = {};

  for (const field of fields) {
    const parts = field.path.replace(/\[\]/g, '').split('.').filter(Boolean);
    if (parts.length === 0) continue;

    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i];
      if (
        !cursor[segment] ||
        typeof cursor[segment] !== 'object' ||
        Array.isArray(cursor[segment])
      ) {
        cursor[segment] = {};
      }
      cursor = cursor[segment] as Record<string, unknown>;
    }

    const leaf = parts[parts.length - 1];
    let val: unknown = field.sampleValue;
    if (field.type === 'decimal') {
      const num = Number(field.sampleValue);
      val = Number.isNaN(num) ? 0 : num;
    } else if (field.type === 'boolean') {
      val = field.sampleValue === 'true';
    } else if (field.type === 'array') {
      try {
        const parsed = JSON.parse(field.sampleValue);
        val = Array.isArray(parsed) ? parsed : [];
      } catch {
        val = [];
      }
    }
    cursor[leaf] = val;
  }

  return JSON.stringify(root, null, 2);
}
