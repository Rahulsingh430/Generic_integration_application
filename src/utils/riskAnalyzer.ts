import type {
  IntegrationProject,
  MappingRule,
  RiskAlert,
  SchemaField,
} from '../types/integration';

const ENUM_SME_KEYWORDS = [
  'unit',
  'uom',
  'picklist',
  'choice',
  'lookup',
  'enum',
  'status',
  'vendor',
  'currency',
  'class',
];

function findSmeCitationForField(
  field: SchemaField,
  rule: MappingRule | undefined,
  smeNotes: string
): string | null {
  if (!smeNotes.trim()) return null;
  const lines = smeNotes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tokens = [
    field.name.toLowerCase(),
    ...(rule?.sourcePaths.map((s) => s.split('.').pop()?.toLowerCase() ?? '') ??
      []),
  ].filter((t) => t.length > 2);

  for (const line of lines) {
    const lower = line.toLowerCase();
    const hitsToken = tokens.some((tok) => lower.includes(tok));
    const hitsEnumKeyword = ENUM_SME_KEYWORDS.some((kw) => lower.includes(kw));
    if (hitsToken && hitsEnumKeyword) {
      return line;
    }
  }
  return null;
}

export function analyzeIntegrationRisks(
  project: IntegrationProject,
  aiSuppliedRisks: RiskAlert[] = []
): RiskAlert[] {
  const alerts: RiskAlert[] = [];
  const seenKeys = new Set<string>();

  const addAlert = (alert: RiskAlert) => {
    const key = `${alert.category}::${alert.fieldPath}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    alerts.push(alert);
  };

  const sourceByPath = new Map<string, SchemaField>();
  for (const field of project.sourceSchema) {
    sourceByPath.set(field.path, field);
  }

  const mappingByTarget = new Map<string, MappingRule>();
  for (const rule of project.mappings) {
    mappingByTarget.set(rule.targetPath, rule);
  }

  // 1. Missing Mandatory Target Fields
  for (const targetField of project.targetSchema) {
    if (!targetField.required) continue;
    const rule = mappingByTarget.get(targetField.path);
    if (!rule) {
      addAlert({
        id: `auto-risk-missing-${targetField.id}`,
        severity: 'high',
        category: 'missing_required',
        fieldPath: targetField.path,
        message: `Mandatory target field "${targetField.path}" (${targetField.type}) has no mapping rule.`,
        suggestedFix: `Map a source field or assign a default rule to "${targetField.path}" before export.`,
      });
    } else if (rule.status !== 'approved') {
      addAlert({
        id: `auto-risk-unapproved-${targetField.id}`,
        severity: rule.status === 'conflict' ? 'high' : 'medium',
        category: 'missing_required',
        fieldPath: targetField.path,
        message: `Mandatory target field "${targetField.path}" is currently marked "${rule.status.replace('_', ' ')}" and requires sign-off.`,
        suggestedFix: `Open "${targetField.path}" in the Rule Inspector, test the expression live, and click Approve.`,
      });
    }
  }

  // 2. Data Type Mismatches (direct mappings across incompatible types)
  for (const rule of project.mappings) {
    const targetField = project.targetSchema.find(
      (f) => f.path === rule.targetPath
    );
    if (!targetField) continue;

    const primarySourcePath = rule.sourcePaths[0];
    const sourceField = primarySourcePath
      ? sourceByPath.get(primarySourcePath)
      : undefined;

    if (
      sourceField &&
      sourceField.type !== targetField.type &&
      rule.transformationType === 'direct'
    ) {
      addAlert({
        id: `auto-risk-type-${rule.id}`,
        severity: 'high',
        category: 'type_mismatch',
        fieldPath: targetField.path,
        message: `Direct mapping from "${sourceField.path}" (${sourceField.type}) to "${targetField.path}" (${targetField.type}) lacks explicit type conversion.`,
        suggestedFix: `Switch transformation type to Formula or Lookup and convert ${sourceField.type} to ${targetField.type}.`,
      });
    } else if (
      sourceField &&
      sourceField.type !== targetField.type &&
      rule.status !== 'approved'
    ) {
      addAlert({
        id: `auto-risk-type-review-${rule.id}`,
        severity: 'medium',
        category: 'type_mismatch',
        fieldPath: targetField.path,
        message: `Cross-type conversion (${sourceField.type} -> ${targetField.type}) on "${targetField.path}" is awaiting verification.`,
        suggestedFix: `Verify edge-case inputs (null, empty string, format) in the Live Rule Sandbox.`,
      });
    }
  }

  // 3. Unresolved Enum / Picklist Lookups flagged in SME notes or lookup rules
  for (const rule of project.mappings) {
    const targetField = project.targetSchema.find(
      (f) => f.path === rule.targetPath
    );
    if (!targetField) continue;

    const smeMatch = findSmeCitationForField(
      targetField,
      rule,
      project.smeNotes
    );
    if (
      (rule.transformationType === 'lookup' || smeMatch) &&
      rule.status !== 'approved'
    ) {
      addAlert({
        id: `auto-risk-enum-${rule.id}`,
        severity: rule.status === 'conflict' ? 'high' : 'medium',
        category: 'enum_lookup',
        fieldPath: targetField.path,
        message: smeMatch
          ? `Unresolved picklist/lookup rule referenced in SME Notes: "${smeMatch.slice(0, 110)}${smeMatch.length > 110 ? '...' : ''}"`
          : `Lookup mapping on "${targetField.path}" has not been approved yet.`,
        suggestedFix: `Confirm all source enum values map cleanly to valid "${targetField.path}" choices and add a fallback.`,
      });
    }
  }

  // 4. Truncation Risk on short text fields with multi-source concatenation or long samples
  for (const rule of project.mappings) {
    const targetField = project.targetSchema.find(
      (f) => f.path === rule.targetPath
    );
    if (!targetField || targetField.type !== 'string') continue;

    const isShortTarget =
      /short_description|name|title|number|code/i.test(targetField.name);
    const hasConcatenation = rule.sourcePaths.length > 1;
    const hasLengthGuard =
      /\.slice\(|\.substring\(|substr\(/i.test(rule.transformationLogic);
    const hasLongSample = rule.sourcePaths.some((sp) => {
      const sf = sourceByPath.get(sp);
      return sf ? sf.sampleValue.length > 40 : false;
    });

    if (
      isShortTarget &&
      (hasConcatenation || hasLongSample) &&
      !hasLengthGuard
    ) {
      addAlert({
        id: `auto-risk-trunc-${rule.id}`,
        severity: 'low',
        category: 'truncation',
        fieldPath: targetField.path,
        message: `"${targetField.path}" combines or ingests long text without an explicit length guard (.slice).`,
        suggestedFix: `Confirm target max length in ${project.targetSystemName} or append .slice(0, 80) to the expression.`,
      });
    }
  }

  // Merge any extra AI-supplied risks that cover distinct field/category pairs
  for (const aiRisk of aiSuppliedRisks) {
    addAlert(aiRisk);
  }

  const severityOrder: Record<RiskAlert['severity'], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  return alerts.sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity]
  );
}
