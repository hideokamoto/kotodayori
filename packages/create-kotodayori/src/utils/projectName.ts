import path from 'node:path';

/**
 * Ensures the project name resolves to a single directory directly under cwd.
 */
export function assertValidProjectName(name: string): void {
  if (name.trim() === '') {
    throw new Error('Project name is required');
  }
  if (path.isAbsolute(name)) {
    throw new Error('Project name must be a relative path');
  }
  if (name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new Error('Project name must not contain path separators or ..');
  }
}

export function validateProjectNameInput(name: string): true | string {
  try {
    assertValidProjectName(name);
    return true;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}