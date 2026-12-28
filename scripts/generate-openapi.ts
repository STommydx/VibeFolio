import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOpenApiDocument } from '../src/schemas/openapi.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'docs', 'openapi.json');

const doc = buildOpenApiDocument('https://vibefolio.cloud.run');
const serialized = JSON.stringify(doc, null, 2) + '\n';

const isCheckMode = process.argv.includes('--check');

if (isCheckMode) {
  if (!fs.existsSync(outPath)) {
    console.error('OpenAPI spec missing at docs/openapi.json. Run `bun run openapi:generate`.');
    process.exit(1);
  }
  const existing = fs.readFileSync(outPath, 'utf8');
  if (existing !== serialized) {
    console.error(
      'OpenAPI spec drift detected: docs/openapi.json is out of date with src/schemas/openapi.ts. Run `bun run openapi:generate`.'
    );
    process.exit(1);
  }
  console.log('OpenAPI spec is up to date (docs/openapi.json).');
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, serialized, 'utf8');
  console.log(`Generated ${path.relative(rootDir, outPath)} (${serialized.length} bytes).`);
}
