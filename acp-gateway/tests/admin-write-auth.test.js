const express = require('express');
const http = require('http');
const { authenticateRequest } = require('../dist/middleware/auth.middleware');
const { routeConfigRouter } = require('../dist/routes/route-config.route');
const { contentRouter } = require('../dist/routes/content.route');
const { authTokenService } = require('../dist/services/auth-token.service');
const { pageRouteService } = require('../dist/services/page-route.service');

function requestJsonWithOptions(server, options) {
  const address = server.address();
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  const headers = {
    ...(options.headers || {}),
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  }

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path: options.path,
        method: options.method || 'GET',
        headers,
      },
      res => {
        let responseBody = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          responseBody += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: responseBody ? JSON.parse(responseBody) : null,
          });
        });
      }
    );

    req.on('error', reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

function makeToken() {
  return authTokenService.createToken({
    userId: 'phone_13800000000',
    openId: 'phone_13800000000',
  }).token;
}

describe('admin write endpoint authentication', () => {
  let server;
  let originalAuthStrictMode;

  beforeEach(done => {
    originalAuthStrictMode = process.env.AUTH_STRICT_MODE;
    delete process.env.AUTH_STRICT_MODE;

    const app = express();
    app.use(express.json());
    app.use(authenticateRequest);
    app.use('/acp/routes', routeConfigRouter);
    app.use('/acp/content', contentRouter);
    server = app.listen(0, done);
  });

  afterEach(done => {
    pageRouteService.deleteRoute('test-auth-route');
    if (originalAuthStrictMode === undefined) {
      delete process.env.AUTH_STRICT_MODE;
    } else {
      process.env.AUTH_STRICT_MODE = originalAuthStrictMode;
    }
    server.close(done);
  });

  test('keeps route configuration reads public', async () => {
    const response = await requestJsonWithOptions(server, {
      path: '/acp/routes',
    });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(0);
    expect(Array.isArray(response.body.data)).toBe(true);
  });

  test('rejects anonymous route configuration writes', async () => {
    const writeRequests = [
      {
        method: 'POST',
        path: '/acp/routes',
        body: {
          id: 'test-auth-route',
          name: '测试路由',
          url: '/pages/test/index.html',
          keywords: ['测试'],
          enabled: true,
          priority: 99,
        },
      },
      {
        method: 'PUT',
        path: '/acp/routes/profile',
        body: {
          name: '被篡改的个人中心',
        },
      },
      {
        method: 'DELETE',
        path: '/acp/routes/profile',
      },
    ];

    for (const request of writeRequests) {
      const response = await requestJsonWithOptions(server, request);
      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        code: 401,
        message: '请先登录',
      });
    }
  });

  test('allows authenticated route configuration writes', async () => {
    const token = makeToken();
    const response = await requestJsonWithOptions(server, {
      method: 'POST',
      path: '/acp/routes',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        id: 'test-auth-route',
        name: '测试路由',
        url: '/pages/test/index.html',
        keywords: ['测试'],
        enabled: true,
        priority: 99,
      },
    });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(0);
    expect(response.body.data.id).toBe('test-auth-route');
  });

  test('keeps content reads public when strict auth mode is disabled', async () => {
    const response = await requestJsonWithOptions(server, {
      path: '/acp/content/recipes',
    });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe(0);
    expect(Array.isArray(response.body.data)).toBe(true);
  });

  test('rejects anonymous content writes even when strict auth mode is disabled', async () => {
    const writeRequests = [
      {
        method: 'PUT',
        path: '/acp/content/recipes',
        body: {
          items: [],
        },
      },
      {
        method: 'PUT',
        path: '/acp/content/exercise-videos',
        body: {
          items: [],
        },
      },
    ];

    for (const request of writeRequests) {
      const response = await requestJsonWithOptions(server, request);
      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        code: 401,
        message: '请先登录',
      });
    }
  });
});
