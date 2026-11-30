import { describe, expect, it } from 'vitest';
import { API } from './types.ts';

describe('API', () => {
  it('has the repo path', () => {
    expect(API.repo).toBe('/api/repo');
  });
});
