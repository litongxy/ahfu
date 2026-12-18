const express = require('express');
const http = require('http');
const { authenticateRequest } = require('../dist/middleware/auth.middleware');
const { medicalRecordRouter } = require('../dist/routes/medical-record.route');
const { authTokenService } = require('../dist/services/auth-token.service');
const { medicalRecordService } = require('../dist/services/medical-record.service');

function makeRecord(overrides = {}) {
  return {
    id: 'mr_base',
    userId: 'phone_13800000000',
    title: '胃痛记录',
    type: 'symptom',
    occurredAt: '2026-06-30T08:00:00.000Z',
    status: 'confirmed',
    allowConsultationReference: true,
    createdAt: '2026-06-30T08:10:00.000Z',
    updatedAt: '2026-06-30T08:10:00.000Z',
    ...overrides,
  };
}

function requestJson(server, path, headers = {}) {
  return requestJsonWithOptions(server, { path, headers });
}

function requestJsonWithOptions(server, options) {
  const address = server.address();
  const port = address.port;
  const headers = options.headers || {};
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  const requestHeaders = {
    ...headers,
  };
  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
    requestHeaders['Content-Length'] = Buffer.byteLength(body);
  }

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: options.path,
        method: options.method || 'GET',
        headers: requestHeaders,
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
            body: JSON.parse(body),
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

describe('medicalRecordRouter', () => {
  let server;

  beforeEach(done => {
    medicalRecordService.clearForTest();

    const app = express();
    app.use(express.json());
    app.use(authenticateRequest);
    app.use('/acp/medical-records', medicalRecordRouter);
    server = app.listen(0, done);
  });

  afterEach(done => {
    server.close(done);
  });

  test('rejects unauthenticated list requests without returning record data', async () => {
    const response = await requestJson(server, '/acp/medical-records');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      code: 401,
      message: '请先登录',
    });
    expect(response.body.data).toBeUndefined();
  });

  test('rejects unauthenticated detail requests without returning record data', async () => {
    const response = await requestJson(server, '/acp/medical-records/mr_any');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      code: 401,
      message: '请先登录',
    });
    expect(response.body.data).toBeUndefined();
  });

  test('rejects unauthenticated consent requests without returning data', async () => {
    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/consents',
      method: 'POST',
      body: {
        purpose: 'medical_record_draft',
        scope: ['create'],
      },
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      code: 401,
      message: '请先登录',
    });
    expect(response.body.data).toBeUndefined();
  });

  test('returns the authenticated user empty list envelope', async () => {
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJson(server, '/acp/medical-records', {
      Authorization: `Bearer ${token}`,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      code: 0,
      data: {
        list: [],
        total: 0,
      },
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  test('returns only owned non-deleted records without exposing userId', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_own_archived',
        title: '过敏复诊',
        type: 'visit',
        occurredAt: '2026-06-28T09:00:00.000Z',
        status: 'archived',
        allowConsultationReference: false,
      }),
      makeRecord({
        id: 'mr_own_confirmed',
        title: '胃痛记录',
      }),
      makeRecord({
        id: 'mr_deleted',
        title: '已删除记录',
        type: 'visit',
        occurredAt: '2026-06-29T08:00:00.000Z',
        status: 'deleted',
      }),
      makeRecord({
        id: 'mr_other_user',
        userId: 'phone_13900000000',
        title: '其他用户记录',
        type: 'medication',
        occurredAt: '2026-07-01T08:00:00.000Z',
      }),
    ]);

    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJson(server, '/acp/medical-records', {
      Authorization: `Bearer ${token}`,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      code: 0,
      data: {
        list: [
          {
            id: 'mr_own_confirmed',
            title: '胃痛记录',
            type: 'symptom',
            occurredAt: '2026-06-30T08:00:00.000Z',
            status: 'confirmed',
            allowConsultationReference: true,
          },
          {
            id: 'mr_own_archived',
            title: '过敏复诊',
            type: 'visit',
            occurredAt: '2026-06-28T09:00:00.000Z',
            status: 'archived',
            allowConsultationReference: false,
          },
        ],
        total: 2,
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('phone_');
  });

  test('returns an owned record detail without exposing userId', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_own_detail',
        title: '胃炎复诊',
        type: 'visit',
        mainIssue: '胃痛复查',
        diagnosis: '慢性胃炎',
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJson(server, '/acp/medical-records/mr_own_detail', {
      Authorization: `Bearer ${token}`,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      code: 0,
      data: {
        record: {
          id: 'mr_own_detail',
          title: '胃炎复诊',
          type: 'visit',
          occurredAt: '2026-06-30T08:00:00.000Z',
          status: 'confirmed',
          allowConsultationReference: true,
          mainIssue: '胃痛复查',
          diagnosis: '慢性胃炎',
          createdAt: '2026-06-30T08:10:00.000Z',
          updatedAt: '2026-06-30T08:10:00.000Z',
        },
      },
    });
    expect(JSON.stringify(response.body)).not.toContain('phone_');
  });

  test('returns generic not found for another user record without leaking details', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_other_detail',
        userId: 'phone_13900000000',
        title: '其他用户敏感病历',
        diagnosis: '不应泄漏的诊断',
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJson(server, '/acp/medical-records/mr_other_detail', {
      Authorization: `Bearer ${token}`,
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      code: 404,
      message: '病历不存在',
    });
    expect(JSON.stringify(response.body)).not.toContain('其他用户敏感病历');
    expect(JSON.stringify(response.body)).not.toContain('不应泄漏的诊断');
    expect(JSON.stringify(response.body)).not.toContain('phone_13900000000');
  });

  test('returns generic not found for deleted owned records without leaking details', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_deleted_detail',
        title: '已删除敏感病历',
        diagnosis: '删除后不应返回',
        status: 'deleted',
        deletedAt: '2026-07-01T08:00:00.000Z',
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJson(server, '/acp/medical-records/mr_deleted_detail', {
      Authorization: `Bearer ${token}`,
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      code: 404,
      message: '病历不存在',
    });
    expect(JSON.stringify(response.body)).not.toContain('已删除敏感病历');
    expect(JSON.stringify(response.body)).not.toContain('删除后不应返回');
  });

  test('rejects draft creation without server-side consent', async () => {
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/drafts',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        sourceType: 'text',
        text: '最近三天饭后胃痛',
      },
    });

    expect(response.status).toBe(400);
    expect(response.body.data).toBeUndefined();
    expect(JSON.stringify(response.body)).not.toContain('phone_');
  });

  test('creates consent and draft for authenticated user without trusting body userId', async () => {
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const consentResponse = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/consents',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
        purpose: 'medical_record_draft',
        scope: ['create', 'ai整理'],
        noticeVersion: '2026-07-02',
      },
    });

    expect(consentResponse.status).toBe(200);
    expect(consentResponse.body.data.consent.id).toMatch(/^mrc_/);

    const draftResponse = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/drafts',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
        consentId: consentResponse.body.data.consent.id,
        sourceType: 'text',
        text: '最近三天饭后胃痛，医生说可能是胃炎。',
      },
    });

    expect(draftResponse.status).toBe(200);
    expect(draftResponse.headers['cache-control']).toBe('no-store');
    expect(draftResponse.body.data.draft).toMatchObject({
      status: 'draft',
      sourceType: 'text',
      type: 'symptom',
    });
    expect(JSON.stringify(draftResponse.body)).not.toContain('phone_');
    expect(medicalRecordService.listRecordsForUser('phone_13800000000')).toEqual({
      list: [],
      total: 0,
    });
  });

  test('returns generic not found for another user draft without leaking details', async () => {
    const consent = medicalRecordService.createConsentForUser('phone_13900000000', {
      purpose: 'medical_record_draft',
      scope: ['create'],
    });
    const draft = await medicalRecordService.createDraftForUser('phone_13900000000', {
      consentId: consent.id,
      sourceType: 'text',
      text: '其他用户敏感病历草稿',
    });
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJson(server, `/acp/medical-records/drafts/${draft.id}`, {
      Authorization: `Bearer ${token}`,
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      code: 404,
      message: '病历草稿不存在',
    });
    expect(JSON.stringify(response.body)).not.toContain('其他用户敏感病历草稿');
    expect(JSON.stringify(response.body)).not.toContain('phone_13900000000');
  });

  test('confirms an owned draft without trusting body userId', async () => {
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });
    const consent = medicalRecordService.createConsentForUser('phone_13800000000', {
      purpose: 'medical_record_draft',
      scope: ['create', 'ai整理'],
    });
    const draft = await medicalRecordService.createDraftForUser('phone_13800000000', {
      consentId: consent.id,
      sourceType: 'text',
      text: '最近三天饭后胃痛，医生说可能是胃炎。',
    });

    const response = await requestJsonWithOptions(server, {
      path: `/acp/medical-records/drafts/${draft.id}/confirm`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
        title: '确认后的胃痛记录',
        type: 'symptom',
        occurredAt: '2026-07-02T09:30',
        mainIssue: '饭后胃痛',
        symptoms: ['胃痛'],
        allowConsultationReference: true,
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.record).toMatchObject({
      title: '确认后的胃痛记录',
      type: 'symptom',
      status: 'confirmed',
      mainIssue: '饭后胃痛',
      symptoms: ['胃痛'],
      allowConsultationReference: true,
    });
    expect(response.body.data.record.id).toMatch(/^mr_/);
    expect(JSON.stringify(response.body)).not.toContain('phone_');
    expect(medicalRecordService.listRecordsForUser('phone_13800000000')).toMatchObject({
      total: 1,
      list: [
        {
          title: '确认后的胃痛记录',
          status: 'confirmed',
        },
      ],
    });
    expect(medicalRecordService.getDraftForUser('phone_13800000000', draft.id)).toBeNull();
  });

  test('returns generic not found when confirming another user draft', async () => {
    const consent = medicalRecordService.createConsentForUser('phone_13900000000', {
      purpose: 'medical_record_draft',
      scope: ['create'],
    });
    const draft = await medicalRecordService.createDraftForUser('phone_13900000000', {
      consentId: consent.id,
      sourceType: 'text',
      text: '其他用户敏感草稿',
    });
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: `/acp/medical-records/drafts/${draft.id}/confirm`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        title: '越权保存',
      },
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      code: 404,
      message: '病历草稿不存在',
    });
    expect(JSON.stringify(response.body)).not.toContain('其他用户敏感草稿');
    expect(JSON.stringify(response.body)).not.toContain('phone_13900000000');
  });

  test('rejects unauthenticated record mutation requests without returning data', async () => {
    const updateResponse = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_any',
      method: 'PUT',
      body: {
        title: '未登录编辑',
      },
    });
    const archiveResponse = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_any/archive',
      method: 'POST',
    });
    const referenceResponse = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_any/consultation-reference',
      method: 'PUT',
      body: {
        allowConsultationReference: false,
      },
    });
    const deleteResponse = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_any',
      method: 'DELETE',
    });

    expect(updateResponse.status).toBe(401);
    expect(archiveResponse.status).toBe(401);
    expect(referenceResponse.status).toBe(401);
    expect(deleteResponse.status).toBe(401);
    expect(updateResponse.body.data).toBeUndefined();
    expect(archiveResponse.body.data).toBeUndefined();
    expect(referenceResponse.body.data).toBeUndefined();
    expect(deleteResponse.body.data).toBeUndefined();
  });

  test('toggles consultation reference for an owned record without trusting body userId', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_reference',
        allowConsultationReference: true,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_reference/consultation-reference',
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
        allowConsultationReference: false,
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.record).toMatchObject({
      id: 'mr_route_reference',
      allowConsultationReference: false,
      status: 'confirmed',
    });
    expect(JSON.stringify(response.body)).not.toContain('phone_');
    expect(medicalRecordService.listRecordsForUser('phone_13800000000')).toMatchObject({
      list: [
        {
          id: 'mr_route_reference',
          allowConsultationReference: false,
        },
      ],
      total: 1,
    });
    expect(medicalRecordService.listConsultationReferenceRecordsForUser('phone_13800000000')).toEqual([]);
  });

  test('rejects consultation reference enable when consent evidence is missing', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_reference_no_consent',
        allowConsultationReference: false,
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_reference_no_consent/consultation-reference',
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        allowConsultationReference: true,
      },
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      code: 400,
      message: '请先确认病历敏感信息处理授权',
    });
    expect(medicalRecordService.getRecordForUser('phone_13800000000', 'mr_route_reference_no_consent')).toMatchObject({
      allowConsultationReference: false,
    });
  });

  test('returns generic not found when toggling another user consultation reference', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_other_reference',
        userId: 'phone_13900000000',
        title: '其他用户可引用病历',
        diagnosis: '不应泄露',
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_other_reference/consultation-reference',
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        allowConsultationReference: false,
      },
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      code: 404,
      message: '病历不存在',
    });
    expect(JSON.stringify(response.body)).not.toContain('其他用户可引用病历');
    expect(JSON.stringify(response.body)).not.toContain('不应泄露');
    expect(JSON.stringify(response.body)).not.toContain('phone_13900000000');
  });

  test('updates an owned record without trusting body userId', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_edit',
        title: '原始记录',
        symptoms: ['胃痛'],
        diagnosis: '胃炎待排',
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_edit',
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
        title: '编辑后的记录',
        symptoms: ['胃痛', '反酸'],
        allowConsultationReference: false,
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.record).toMatchObject({
      id: 'mr_route_edit',
      title: '编辑后的记录',
      symptoms: ['胃痛', '反酸'],
      allowConsultationReference: false,
      status: 'confirmed',
    });
    expect(JSON.stringify(response.body)).not.toContain('phone_');
    expect(medicalRecordService.getRecordForUser('phone_13800000000', 'mr_route_edit')).toMatchObject({
      title: '编辑后的记录',
      allowConsultationReference: false,
    });
  });

  test('returns generic not found when updating another user record', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_other_edit',
        userId: 'phone_13900000000',
        title: '其他用户敏感记录',
        diagnosis: '不应泄露的诊断',
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_other_edit',
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        title: '越权编辑',
      },
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      code: 404,
      message: '病历不存在',
    });
    expect(JSON.stringify(response.body)).not.toContain('其他用户敏感记录');
    expect(JSON.stringify(response.body)).not.toContain('不应泄露的诊断');
    expect(JSON.stringify(response.body)).not.toContain('phone_13900000000');
  });

  test('archives an owned record and keeps the reference toggle visible', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_archive',
        allowConsultationReference: false,
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_archive/archive',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
      },
    });

    expect(response.status).toBe(200);
    expect(response.body.data.record).toMatchObject({
      id: 'mr_route_archive',
      status: 'archived',
      allowConsultationReference: false,
    });
    expect(response.body.data.record.archivedAt).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toContain('phone_');
    expect(medicalRecordService.listRecordsForUser('phone_13800000000')).toMatchObject({
      list: [
        {
          id: 'mr_route_archive',
          status: 'archived',
          allowConsultationReference: false,
        },
      ],
      total: 1,
    });
  });

  test('deletes an owned record and makes it unavailable through detail and list', async () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_route_delete',
        title: '删除接口敏感记录',
        diagnosis: '删除后不应返回',
        allowConsultationReference: true,
      }),
    ]);
    const { token } = authTokenService.createToken({
      userId: 'phone_13800000000',
      openId: 'phone_13800000000',
    });

    const response = await requestJsonWithOptions(server, {
      path: '/acp/medical-records/mr_route_delete',
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: {
        userId: 'phone_13900000000',
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      code: 0,
      data: {
        deleted: true,
      },
    });
    expect(medicalRecordService.getRecordForUser('phone_13800000000', 'mr_route_delete')).toBeNull();
    expect(medicalRecordService.listRecordsForUser('phone_13800000000')).toEqual({ list: [], total: 0 });
    expect(medicalRecordService.getTombstonesForTest()).toHaveLength(1);
    expect(JSON.stringify(medicalRecordService.getTombstonesForTest()[0])).not.toContain('删除接口敏感记录');

    const detailResponse = await requestJson(server, '/acp/medical-records/mr_route_delete', {
      Authorization: `Bearer ${token}`,
    });
    expect(detailResponse.status).toBe(404);
    expect(JSON.stringify(detailResponse.body)).not.toContain('删除后不应返回');
  });
});
