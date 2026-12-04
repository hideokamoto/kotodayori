import { describe, it, expect } from 'vitest';
import { assertValidProjectName, validateProjectNameInput } from './projectName.js';

describe('assertValidProjectName', () => {
  it('accepts a simple directory name', () => {
    expect(() => assertValidProjectName('my-app')).not.toThrow();
  });

  it('rejects empty names', () => {
    expect(() => assertValidProjectName('   ')).toThrow(/required/);
  });

  it('rejects parent traversal', () => {
    expect(() => assertValidProjectName('../escape')).toThrow(/path/);
  });

  it('rejects path separators', () => {
    expect(() => assertValidProjectName('foo/bar')).toThrow(/path/);
    expect(() => assertValidProjectName('foo\\bar')).toThrow(/path/);
  });

  it('rejects absolute paths', () => {
    expect(() => assertValidProjectName('/tmp/out')).toThrow(/relative/);
  });
});

describe('validateProjectNameInput', () => {
  it('returns true for valid names', () => {
    expect(validateProjectNameInput('webhooks')).toBe(true);
  });

  it('returns an error message for invalid names', () => {
    expect(validateProjectNameInput('..')).toBeTypeOf('string');
  });
});