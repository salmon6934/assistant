function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function checkType(value, expectedType) {
  switch (expectedType) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isPlainObject(value);
    default:
      return true;
  }
}

export function validateToolArgs(schema, args) {
  const errors = [];
  const safeArgs = args === undefined || args === null ? {} : args;

  if (!isPlainObject(safeArgs)) {
    return { valid: false, errors: ['Tool arguments must be a JSON object.'], value: null };
  }

  const properties = schema?.properties || {};
  const required = Array.isArray(schema?.required) ? schema.required : [];

  for (const field of required) {
    if (safeArgs[field] === undefined || safeArgs[field] === null) {
      errors.push(`Missing required argument "${field}".`);
    }
  }

  if (schema?.additionalProperties === false) {
    for (const key of Object.keys(safeArgs)) {
      if (!Object.prototype.hasOwnProperty.call(properties, key)) {
        errors.push(`Unknown argument "${key}".`);
      }
    }
  }

  for (const [key, propSchema] of Object.entries(properties)) {
    const val = safeArgs[key];
    if (val === undefined) continue;

    if (propSchema.type && !checkType(val, propSchema.type)) {
      errors.push(`Argument "${key}" must be of type "${propSchema.type}".`);
      continue;
    }

    if (Array.isArray(propSchema.enum) && !propSchema.enum.includes(val)) {
      errors.push(
        `Argument "${key}" must be one of: ${propSchema.enum.join(', ')}.`
      );
    }

    if (propSchema.type === 'string') {
      if (typeof propSchema.minLength === 'number' && val.length < propSchema.minLength) {
        errors.push(`Argument "${key}" must be at least ${propSchema.minLength} characters.`);
      }
      if (typeof propSchema.maxLength === 'number' && val.length > propSchema.maxLength) {
        errors.push(`Argument "${key}" must be at most ${propSchema.maxLength} characters.`);
      }
    }

    if (propSchema.type === 'number' || propSchema.type === 'integer') {
      if (typeof propSchema.minimum === 'number' && val < propSchema.minimum) {
        errors.push(`Argument "${key}" must be >= ${propSchema.minimum}.`);
      }
      if (typeof propSchema.maximum === 'number' && val > propSchema.maximum) {
        errors.push(`Argument "${key}" must be <= ${propSchema.maximum}.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    value: safeArgs,
  };
}
