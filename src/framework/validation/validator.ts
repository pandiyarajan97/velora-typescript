import { DatabaseManager } from '../database/database.js';

export class ValidationException extends Error {
  public readonly status = 422;
  constructor(
    public readonly errors: Record<string, string[]>,
    message = 'The given data was invalid.'
  ) {
    super(message);
    this.name = 'ValidationException';
  }
}

export interface OpenApiFieldSpec {
  type: 'string' | 'number' | 'integer' | 'boolean';
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  format?: string;
  enum?: string[];
  description?: string;
}

/**
 * FastAPI-inspired typed schema contract: compiles to both Laravel runtime validation
 * rules and OpenAPI 3.1 JSON Schema components.
 */
export function schemaToRules(fields: Record<string, OpenApiFieldSpec>): Record<string, string> {
  const rules: Record<string, string> = {};
  for (const [key, spec] of Object.entries(fields)) {
    const parts: string[] = [];
    parts.push(spec.required === false ? 'sometimes' : 'required');
    parts.push(spec.type === 'integer' || spec.type === 'number' ? 'numeric' : spec.type);
    if (spec.format === 'email') parts.push('email');
    if (spec.minLength !== undefined) parts.push(`min:${spec.minLength}`);
    if (spec.maxLength !== undefined) parts.push(`max:${spec.maxLength}`);
    if (spec.enum?.length) parts.push(`in:${spec.enum.join(',')}`);
    rules[key] = parts.join('|');
  }
  return rules;
}

export function schemaToOpenApi(fields: Record<string, OpenApiFieldSpec>): Record<string, any> {
  const properties: Record<string, any> = {};
  const required: string[] = [];
  for (const [key, spec] of Object.entries(fields)) {
    const prop: Record<string, any> = { type: spec.type };
    if (spec.minLength !== undefined) prop.minLength = spec.minLength;
    if (spec.maxLength !== undefined) prop.maxLength = spec.maxLength;
    if (spec.format) prop.format = spec.format;
    if (spec.enum) prop.enum = spec.enum;
    if (spec.description) prop.description = spec.description;
    properties[key] = prop;
    if (spec.required !== false) required.push(key);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

/** Validates request data against Laravel pipe-delimited rules (including unique/exists). */
export class Validator {
  constructor(private readonly db?: DatabaseManager) {}

  validate<T extends Record<string, any> = Record<string, any>>(
    data: Record<string, any>,
    rules: Record<string, string>
  ): T {
    const errors: Record<string, string[]> = {};
    const validated: Record<string, any> = {};

    for (const [field, ruleStr] of Object.entries(rules)) {
      const ruleList = ruleStr.split('|').map((r) => r.trim()).filter(Boolean);
      const hasSometimes = ruleList.includes('sometimes');
      const exists = field in data;
      if (hasSometimes && !exists) continue;

      const val = data[field];
      let valid = true;
      for (const raw of ruleList) {
        if (raw === 'sometimes') continue;
        const idx = raw.indexOf(':');
        const name = idx >= 0 ? raw.slice(0, idx) : raw;
        const param = idx >= 0 ? raw.slice(idx + 1) : '';
        const msg = this.checkRule(field, val, exists, name, param, data);
        if (msg) {
          errors[field] = [...(errors[field] ?? []), msg];
          valid = false;
        }
      }
      if (valid && exists) {
        validated[field] = val;
      }
    }

    if (Object.keys(errors).length > 0) {
      throw new ValidationException(errors);
    }
    return validated as T;
  }

  private checkRule(
    field: string,
    val: any,
    exists: boolean,
    name: string,
    param: string,
    data: Record<string, any>
  ): string | undefined {
    const isEmpty = !exists || val === undefined || val === null || String(val).trim() === '';
    if (name === 'required') {
      return isEmpty ? `The ${field} field is required.` : undefined;
    }
    if (isEmpty) return undefined;

    switch (name) {
      case 'string':
        if (typeof val !== 'string') return `The ${field} must be a string.`;
        break;
      case 'boolean':
        if (typeof val !== 'boolean') return `The ${field} field must be true or false.`;
        break;
      case 'numeric':
        if (typeof val !== 'number' && Number.isNaN(Number(val))) return `The ${field} must be a number.`;
        break;
      case 'email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val))) return `The ${field} must be a valid email address.`;
        break;
      case 'min': {
        const limit = Number(param);
        if (typeof val === 'string' && val.length < limit) {
          return `The ${field} must be at least ${limit} characters.`;
        }
        break;
      }
      case 'max': {
        const limit = Number(param);
        if (typeof val === 'string' && val.length > limit) {
          return `The ${field} may not be greater than ${limit} characters.`;
        }
        break;
      }
      case 'in': {
        const allowed = param.split(',').map((s) => s.trim());
        if (!allowed.includes(String(val))) return `The selected ${field} is invalid.`;
        break;
      }
      case 'confirmed':
        if (data[`${field}_confirmation`] !== val) return `The ${field} confirmation does not match.`;
        break;
      case 'unique':
        if (this.db) {
          const [table, col = field] = param.split(',');
          const existing = this.db.table(table).where(col, val).first();
          if (existing) return `The ${field} has already been taken.`;
        }
        break;
      case 'exists':
        if (this.db) {
          const [table, col = field] = param.split(',');
          const existing = this.db.table(table).where(col, val).first();
          if (!existing) return `The selected ${field} is invalid.`;
        }
        break;
    }
    return undefined;
  }
}
