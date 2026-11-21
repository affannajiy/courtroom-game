// Validates every case file and compiles the shipped ones to src/generated/cases.json.
// Run: npm run cases (also runs before dev, build and test).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAll } from './validate.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { data, problems } = validateAll(root);

if (problems.length || !data) {
  console.error(`\nThe case files have ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n`);
  for (const p of problems) console.error(`  ${p.file}:${p.line}  ${p.message}`);
  console.error('\nNothing was compiled. Fix the problems above and run `npm run cases` again.\n');
  process.exit(1);
}

const outDir = path.join(root, 'src', 'generated');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'cases.json'), JSON.stringify(data));
console.log(`Cases OK: ${data.cases.map((c) => c.id).join(', ')} compiled (legal register checked ${data.checkedOn}).`);
