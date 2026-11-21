import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadShared, readClaims, safeUrl, splitLinks, validateAll, validateCase } from './validate.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const legal = readClaims(fs.readFileSync(path.join(root, 'LEGAL_SOURCES.md'), 'utf8'));
const { shared } = loadShared(root);
const c01 = fs.readFileSync(path.join(root, 'cases/C01/case.yaml'), 'utf8');

describe('case validator', () => {
  it('passes every case in the repo', () => {
    const { problems } = validateAll(root);
    expect(problems).toEqual([]);
  });

  it('reads the legal register statuses', () => {
    expect(legal.claims['L-001']?.status).toBe('verified');
    expect(legal.claims['L-007b']?.status).toBe('case_law');
    expect(legal.claims['L-016']?.status).toBe('corroborated');
    expect(legal.claims['L-027']?.status).toBe('unverified');
  });

  it('turns Markdown source links into buttons, not raw text', () => {
    const l8b = legal.claims['L-008b']!;
    expect(l8b.source).not.toContain('http');
    expect(l8b.cite).toBe('');
    expect(l8b.links.map((l) => l.label)).toEqual(['Malay Mail 2022', 'LoyarBurok 2011']);
    const l006b = legal.claims['L-006b']!;
    expect(l006b.cite).toBe('PP v Audrey Keong Mei Cheng (CA, 1997)');
    // A statute row links to the copy of the Act listed in "Versions checked".
    const l001 = legal.claims['L-001']!;
    expect(l001.cite).toBe('Act 574 s.379A');
    expect(l001.links[0]?.label).toBe('Penal Code');
    expect(legal.problems).toEqual([]);
  });

  it('keeps brackets inside a URL and accepts only https links', () => {
    const r = splitLinks('[CPC](https://x.org/a_(b)_(c).pdf) · s.173');
    expect(r.links).toEqual([{ label: 'CPC', url: 'https://x.org/a_(b)_(c).pdf' }]);
    expect(r.text).toBe('s.173');
    expect(safeUrl('https://example.org/x')).toBe(true);
    expect(safeUrl('http://example.org/x')).toBe(false);
    expect(safeUrl('javascript:alert(1)')).toBe(false);
    const bad = readClaims('| L-900 | x | [Bad](javascript:alert(1)) | ✅ | C01 |');
    expect(bad.claims['L-900']?.links).toEqual([]);
    expect(bad.problems).toHaveLength(1);
  });

  it('blocks a shipped case that cites a 🟡 claim, but allows it in a draft', () => {
    const bad = c01.replace('claims: [L-001, L-003, L-022]', 'claims: [L-001, L-003, L-016]');
    const shipped = validateCase('C01', bad, shared, legal.claims, 'C01');
    expect(shipped.problems.some((p) => p.message.includes('L-016'))).toBe(true);
    const draft = validateCase('C01', bad.replace('status: shipped', 'status: draft'), shared, legal.claims, 'C01');
    expect(draft.problems).toEqual([]);
  });

  it('reports unknown claims and speakers with a line number', () => {
    const bad = c01.replace('speaker: pw1\n    stage: chief\n    text: "I am a security', 'speaker: ghost\n    stage: chief\n    text: "I am a security');
    const { problems } = validateCase('C01', bad, shared, legal.claims, 'C01');
    const p = problems.find((x) => x.message.includes('ghost'));
    expect(p).toBeDefined();
    expect(p!.line).toBeGreaterThan(100);
  });

  it('rejects a well-rated sentence beyond a Magistrate’s powers', () => {
    const bad = c01.replace('{ if: { years: { gte: 5.01 } }, rating: wrong, fatal: true, feedback: "The sentence is beyond', '{ if: { years: { gte: 7.01 } }, rating: wrong, fatal: true, feedback: "The sentence is beyond');
    const { problems } = validateCase('C01', bad, shared, legal.claims, 'C01');
    expect(problems.some((p) => p.message.includes("Magistrate's powers"))).toBe(true);
  });

  it('rejects a condition that points at a later beat', () => {
    const bad = c01.replace('when: [{ beat: d_plea, is: reject }]', 'when: [{ beat: o_hearsay, is: sustain }]');
    const { problems } = validateCase('C01', bad, shared, legal.claims, 'C01');
    expect(problems.some((p) => p.message.includes('o_hearsay'))).toBe(true);
  });
});
