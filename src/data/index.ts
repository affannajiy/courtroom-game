// Compiled case data. Built by `npm run cases` from cases/**/*.yaml.
import compiled from '../generated/cases.json';
import type { CaseFile, CompiledData, GlossaryEntry } from '../types/case';

export const DATA = compiled as unknown as CompiledData;

const byId = new Map(DATA.cases.map((c) => [c.id, c]));

export function getCase(id: string): CaseFile | undefined {
  return byId.get(id);
}

export const CASES: readonly CaseFile[] = DATA.cases;
export const GLOSSARY: readonly GlossaryEntry[] = DATA.glossary;

export function benchCard(id: string) {
  return DATA.benchbook.find((b) => b.id === id);
}

export function claim(id: string) {
  return DATA.claims[id];
}
