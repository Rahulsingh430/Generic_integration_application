export type SchemaFieldType =
  | 'string'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'object'
  | 'array';

export interface SchemaField {
  id: string;
  path: string;
  name: string;
  type: SchemaFieldType;
  required: boolean;
  sampleValue: string;
  description: string;
}

export type TransformationType = 'direct' | 'formula' | 'lookup' | 'default';

export type MappingStatus = 'approved' | 'needs_review' | 'conflict';

export interface MappingRule {
  id: string;
  sourcePaths: string[];
  targetPath: string;
  transformationType: TransformationType;
  transformationLogic: string;
  confidence: number;
  reasoning: string;
  citations: string[];
  status: MappingStatus;
}

export type RiskSeverity = 'high' | 'medium' | 'low';

export type RiskCategory =
  | 'type_mismatch'
  | 'missing_required'
  | 'enum_lookup'
  | 'truncation';

export interface RiskAlert {
  id: string;
  severity: RiskSeverity;
  category: RiskCategory;
  fieldPath: string;
  message: string;
  suggestedFix: string;
}

export interface IntegrationProject {
  id: string;
  name: string;
  sourceSystemName: string;
  targetSystemName: string;
  sourceSchema: SchemaField[];
  targetSchema: SchemaField[];
  historicalMappingsCsv: string;
  smeNotes: string;
  mappings: MappingRule[];
  risks: RiskAlert[];
}
