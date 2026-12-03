import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApiUrl, buildHealthUrl, resolveApiBaseUrl } from '../src/services/apiConfig.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('Admin resolveApiBaseUrl fails clearly when VITE_API_BASE_URL is missing and blocks staging -> prod', () => {
  assert.throws(() => resolveApiBaseUrl({}), /Missing required VITE_API_BASE_URL/i);
  assert.throws(
    () =>
      resolveApiBaseUrl({
        VITE_API_BASE_URL: 'https://aquagrow.onrender.com/api',
        VITE_APP_ENV: 'staging',
      }),
    /production host/i
  );
  assert.equal(
    resolveApiBaseUrl({
      VITE_API_BASE_URL: 'https://aquagrow-core-api-staging.onrender.com/api/',
      VITE_APP_ENV: 'staging',
    }),
    'https://aquagrow-core-api-staging.onrender.com/api'
  );
});

test('Admin buildApiUrl prevents duplicate /api/api/ paths and builds /api/health cleanly', () => {
  const base = 'https://aquagrow-core-api-staging.onrender.com/api';
  assert.equal(buildApiUrl('/sales/invoices', base), `${base}/sales/invoices`);
  assert.equal(buildApiUrl('/api/sales/invoices', base), `${base}/sales/invoices`);
  assert.equal(buildApiUrl('/api/whatsapp/messages?status=failed', base), `${base}/whatsapp/messages?status=failed`);
  assert.equal(buildHealthUrl(base), 'https://aquagrow-core-api-staging.onrender.com/api/health');
});

test('Admin source code has no client-side GEMINI_API_KEY bundling, no silent prod fallback, and no /api/ prefix calls', async () => {
  const pagesDir = path.join(rootDir, 'src', 'pages');
  const servicesDir = path.join(rootDir, 'src', 'services');
  const files = [
    path.join(rootDir, 'vite.config.ts'),
    ...(await fs.readdir(servicesDir)).map((f) => path.join(servicesDir, f)),
    ...(await fs.readdir(pagesDir)).map((f) => path.join(pagesDir, f)),
  ];

  for (const file of files) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const text = await fs.readFile(file, 'utf8');
    assert.equal(text.includes('GEMINI_API_KEY'), false, `Unexpected GEMINI_API_KEY in ${file}`);
    assert.equal(text.includes('https://aquagrow.onrender.com'), false, `Unexpected prod fallback in ${file}`);
    assert.equal(/apiFetch[^(]*\(['"`]\/api\//.test(text), false, `Unexpected /api/ apiFetch prefix in ${file}`);
  }
});
