import { describe, expect, it } from 'vitest';
import { safeUrl, slug } from '../../src/ui/dom';

describe('DOM helper rules', () => {
  it('refuses script and data URLs, but allows pictures and blobs', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:x', 'java\tscript:x', 'vbscript:x', 'data:text/html,<b>'])
      expect(safeUrl(bad), bad).toBe(false);
    for (const ok of ['maps/a.webp', './x', 'blob:http://x/1', 'data:image/png;base64,AA', 'https://example.test/'])
      expect(safeUrl(ok), ok).toBe(true);
  });

  it('makes file names safe', () => {
    expect(slug('Border: 2F / Archives!')).toBe('border-2f-archives');
    expect(slug('***')).toBe('strat');
  });
});
