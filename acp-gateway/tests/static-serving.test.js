const express = require('express');
const http = require('http');
const { configureStaticAssets } = require('../dist/index');

function requestText(server, path) {
  const address = server.address();

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method: 'GET',
      },
      res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body,
          });
        });
      }
    );

    req.on('error', reject);
    req.end();
  });
}

describe('configureStaticAssets', () => {
  let server;

  beforeEach(done => {
    const app = express();
    configureStaticAssets(app);
    server = app.listen(0, done);
  });

  afterEach(done => {
    server.close(done);
  });

  test('serves the intended frontend entrypoints and assets', async () => {
    const expectedPublicPaths = [
      '/chat.html',
      '/styles/common.css',
      '/scripts/auth-client.js',
      '/data/recipes.js',
      '/pages/profile/index.html',
      '/pages/medical-records/index.html',
      '/pages/medical-records/create.html',
      '/pages/medical-records/detail.html',
      '/pages/report-analysis/index.html',
    ];

    for (const path of expectedPublicPaths) {
      const response = await requestText(server, path);
      expect(response.status).toBe(200);
      expect(response.body.length).toBeGreaterThan(0);
    }
  });

  test('keeps Cloudflare-compatible page aliases available', async () => {
    const aliases = [
      '/chat',
      '/profile',
      '/pages/profile',
      '/recipe',
      '/exercise',
      '/medical-records',
      '/medical-records/create',
      '/medical-records/detail',
      '/report-analysis',
    ];

    for (const path of aliases) {
      const response = await requestText(server, path);
      expect(response.status).toBe(200);
      expect(response.body.length).toBeGreaterThan(0);
    }
  });

  test('does not expose repository, source, upload, or private data files', async () => {
    const blockedPaths = [
      '/key.pem',
      '/scripts/build-cloudflare-worker.mjs',
      '/scripts/deploy-cloudflare-worker.sh',
      '/acp-gateway/src/index.ts',
      '/acp-gateway/uploads/reports/0010900225880955.pdf',
      '/acp-gateway/data/phone-accounts.json',
      '/acp-gateway/.env',
    ];

    for (const path of blockedPaths) {
      const response = await requestText(server, path);
      expect(response.status).toBe(404);
    }
  });
});
