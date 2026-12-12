import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const androidWebDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'web');

if (!fs.existsSync(distDir)) {
  console.error('dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

fs.rmSync(androidWebDir, { recursive: true, force: true });
fs.mkdirSync(androidWebDir, { recursive: true });
fs.cpSync(distDir, androidWebDir, { recursive: true, force: true });
console.log(`Synced ${distDir} -> ${androidWebDir}`);
