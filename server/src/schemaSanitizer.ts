import type { FunctionDeclaration } from '@google/genai';

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  '$schema',
  '$id',
  '$ref',
  '$defs',
  'definitions',
  'additionalProperties',
  'unevaluatedProperties',
  'patternProperties',
  'examples',
  'default',
  'title',
  'const',
  'contentMediaType',
  'contentEncoding',
]);

export function sanitizeSchemaForGemini(rawSchema: unknown): Record<string, unknown> {
  if (!rawSchema || typeof rawSchema !== 'object' || Array.isArray(rawSchema)) {
    return { type: 'OBJECT', properties: {} };
  }
  const cleaned = cleanNode(rawSchema as Record<string, unknown>);
  if (!cleaned.type) cleaned.type = 'OBJECT';
  if (cleaned.type === 'OBJECT' && !cleaned.properties) cleaned.properties = {};
  return cleaned;
}

function mapTypeString(t: string): string {
  switch (t.toLowerCase()) {
    case 'string':
      return 'STRING';
    case 'number':
      return 'NUMBER';
    case 'integer':
      return 'INTEGER';
    case 'boolean':
      return 'BOOLEAN';
    case 'array':
      return 'ARRAY';
    case 'object':
      return 'OBJECT';
    default:
      return 'STRING';
  }
}

function cleanNode(node: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let nullable = Boolean(node.nullable);

  if (Array.isArray(node.type)) {
    const types = (node.type as unknown[]).filter((x): x is string => typeof x === 'string');
    if (types.includes('null')) nullable = true;
    const nonNull = types.filter((t) => t !== 'null');
    out.type = nonNull.length > 0 ? mapTypeString(nonNull[0]) : 'STRING';
  } else if (typeof node.type === 'string') {
    if (node.type.toLowerCase() === 'null') {
      out.type = 'STRING';
      nullable = true;
    } else {
      out.type = mapTypeString(node.type);
    }
  }

  const unionList = (Array.isArray(node.anyOf) ? node.anyOf : Array.isArray(node.oneOf) ? node.oneOf : null) as
    | Record<string, unknown>[]
    | null;
  if (unionList && !out.type) {
    const nonNullBranches = unionList.filter((b) => b && b.type !== 'null');
    if (nonNullBranches.length < unionList.length) nullable = true;
    if (nonNullBranches.length > 0) {
      Object.assign(out, cleanNode(nonNullBranches[0]));
    } else {
      out.type = 'STRING';
    }
  }

  if (typeof node.description === 'string' && node.description.trim()) {
    out.description = node.description.trim();
  }

  if (Array.isArray(node.enum)) {
    const validEnums = node.enum.filter((v) => v !== null && v !== undefined).map((v) => String(v));
    if (validEnums.length > 0) {
      out.type = 'STRING';
      out.enum = validEnums;
    }
  }

  if (node.properties && typeof node.properties === 'object' && !Array.isArray(node.properties)) {
    out.type = 'OBJECT';
    const propsOut: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.properties as Record<string, unknown>)) {
      if (UNSUPPORTED_SCHEMA_KEYS.has(k)) continue;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        propsOut[k] = cleanNode(v as Record<string, unknown>);
      } else {
        propsOut[k] = { type: 'STRING' };
      }
    }
    out.properties = propsOut;

    if (Array.isArray(node.required)) {
      const validReq = (node.required as unknown[]).filter(
        (r): r is string => typeof r === 'string' && Object.prototype.hasOwnProperty.call(propsOut, r)
      );
      if (validReq.length > 0) out.required = validReq;
    }
  }

  if (out.type === 'ARRAY') {
    out.items =
      node.items && typeof node.items === 'object' && !Array.isArray(node.items)
        ? cleanNode(node.items as Record<string, unknown>)
        : { type: 'STRING' };
  }

  if (!out.type) {
    out.type = 'OBJECT';
    out.properties = {};
  }
  if (out.type === 'OBJECT' && !out.properties) {
    out.properties = {};
  }
  if (nullable) {
    out.nullable = true;
  }
  return out;
}

export function mcpToolToGeminiDeclaration(tool: {
  name: string;
  description?: string;
  inputSchema?: unknown;
}): FunctionDeclaration {
  // Gemini function names allow [a-zA-Z0-9_.:-], sanitize dots if needed by keeping original mapping in caller
  return {
    name: tool.name.replace(/\./g, '__'),
    description: (tool.description || `Ejecuta la herramienta ${tool.name} en Autodesk Civil 3D.`).slice(0, 1024),
    parameters: sanitizeSchemaForGemini(tool.inputSchema) as any,
  };
}
