/** Run from frontend with node e2e/run-eye-power.mjs. Never connects to an existing store. */
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { once } from 'node:events';

const backend = createRequire(new URL('../../backend/package.json', import.meta.url));
const { MongoMemoryServer } = backend('mongodb-memory-server');
const mongoose = backend('mongoose');
const database = await MongoMemoryServer.create();
const host = '127.0.0.1';
const base = 'http://' + host + ':5394';
let api, vite;
try {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    SMTP_HOST: '',
    PAYMENT_PROVIDER: 'mock',
    OTP_PROVIDER: 'mock',
    UPLOAD_PROVIDER: 'mock',
    SEED_ADMIN_EMAIL: 'admin@onlinechasmewala.com',
    SEED_ADMIN_PASSWORD: 'Admin@123',
    MONGODB_URI: database.getUri(),
    CLIENT_URL: base,
    API_PREFIX: '/api/v1',
    VITE_API_URL: '/api/v1',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
  });
  const { createApp } = await import('../../backend/src/app.js');
  const { seedAll } = await import('../../backend/src/utils/seedData.js');
  await mongoose.connect(database.getUri());
  await seedAll();
  api = createApp().listen(0, host);
  await once(api, 'listening');
  const frontend = fileURLToPath(new URL('../', import.meta.url));
  const options = {
    root: frontend,
    logLevel: 'error',
    build: { outDir: 'node_modules/.cache/eye-power-preview', emptyOutDir: false },
  };
  process.env.NODE_ENV = 'production';
  await build(options);
  process.env.NODE_ENV = 'test';
  vite = await preview({
    ...options,
    preview: {
      host,
      port: 5394,
      strictPort: true,
      proxy: { '/api': 'http://' + host + ':' + api.address().port },
    },
  });

  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  const specs = process.argv.includes('--all') ? [] : ['eye-power.spec.js'];
  const child = spawn(process.execPath, [cli, 'test', '--workers=1', ...specs], {
    cwd: frontend,
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, E2E_BASE_URL: base, EYE_POWER_ISOLATED: '1' },
  });
  const [status] = await once(child, 'exit');
  process.exitCode = status ?? 1;
} finally {
  vite?.httpServer.close();
  api?.close();
  await mongoose.disconnect();
  await database.stop();
}
