const fs = require('fs');
const os = require('os');
const path = require('path');
const { medicalRecordService } = require('../dist/services/medical-record.service');
const { MedicalRecordService } = require('../dist/services/medical-record.service');
const { reportService } = require('../dist/services/report.service');

function createTempStorePath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medical-record-store-'));
  return {
    dir,
    storePath: path.join(dir, 'records.json'),
    draftStorePath: path.join(dir, 'drafts.json'),
    consentStorePath: path.join(dir, 'consents.json'),
    tombstoneStorePath: path.join(dir, 'tombstones.json'),
  };
}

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

describe('medicalRecordService', () => {
  beforeEach(() => {
    medicalRecordService.clearForTest();
  });

  test('returns an empty list for a user with no medical records', () => {
    const result = medicalRecordService.listRecordsForUser('phone_13800000000');

    expect(result).toEqual({
      list: [],
      total: 0,
    });
  });

  test('returns only non-deleted records owned by the authenticated user', () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_own_confirmed',
        title: '胃痛记录',
      }),
      makeRecord({
        id: 'mr_deleted',
        title: '已删除记录',
        type: 'visit',
        occurredAt: '2026-06-28T08:00:00.000Z',
        status: 'deleted',
        allowConsultationReference: false,
      }),
      makeRecord({
        id: 'mr_other_user',
        userId: 'phone_13900000000',
        title: '其他用户记录',
        type: 'medication',
        occurredAt: '2026-06-29T08:00:00.000Z',
      }),
      makeRecord({
        id: 'mr_unknown_status',
        title: '未知状态记录',
        occurredAt: '2026-07-01T08:00:00.000Z',
        status: 'pending',
      }),
    ]);

    const result = medicalRecordService.listRecordsForUser('phone_13800000000');

    expect(result).toEqual({
      list: [
        {
          id: 'mr_own_confirmed',
          title: '胃痛记录',
          type: 'symptom',
          occurredAt: '2026-06-30T08:00:00.000Z',
          status: 'confirmed',
          allowConsultationReference: true,
        },
      ],
      total: 1,
    });
  });

  test('sorts visible records by parsed occurrence time descending', () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_late_offset',
        title: '夜间发热',
        occurredAt: '2026-07-01T00:30:00+08:00',
        status: 'draft',
      }),
      makeRecord({
        id: 'mr_earlier_utc',
        title: '午后咳嗽',
        occurredAt: '2026-06-30T18:00:00.000Z',
      }),
      makeRecord({
        id: 'mr_invalid_time',
        title: '时间异常记录',
        type: 'visit',
        occurredAt: 'not-a-date',
        status: 'archived',
        allowConsultationReference: false,
      }),
    ]);

    const result = medicalRecordService.listRecordsForUser('phone_13800000000');

    expect(result.list.map(record => record.id)).toEqual([
      'mr_earlier_utc',
      'mr_late_offset',
      'mr_invalid_time',
    ]);
  });

  test('persists records through an isolated JSON store and reloads without exposing userId', () => {
    const { dir, storePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath });
      service.upsertRecord(makeRecord({
        id: 'mr_persisted',
        mainIssue: '饭后胃痛',
        diagnosis: '慢性胃炎',
        linkedReportIds: ['report_abc'],
      }));

      const reloaded = new MedicalRecordService({ storePath });
      const detail = reloaded.getRecordForUser('phone_13800000000', 'mr_persisted');

      expect(detail).toMatchObject({
        id: 'mr_persisted',
        title: '胃痛记录',
        type: 'symptom',
        status: 'confirmed',
        mainIssue: '饭后胃痛',
        diagnosis: '慢性胃炎',
        linkedReportIds: ['report_abc'],
      });
      expect(JSON.stringify(detail)).not.toContain('phone_13800000000');
      expect(reloaded.listRecordsForUser('phone_13800000000').total).toBe(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('uses a runtime upload path for the default store location', () => {
    const service = new MedicalRecordService();

    expect(service.getStorePathForTest()).toContain(`${path.sep}uploads${path.sep}medical-records${path.sep}medical-records.json`);
    expect(service.getStorePathForTest()).not.toContain(`${path.sep}data${path.sep}medical-records.json`);
  });

  test('fails and rolls back memory state when persistence fails', () => {
    const { dir, storePath } = createTempStorePath();
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.writeFileSync(dir, 'not a directory', 'utf8');
      const service = new MedicalRecordService({ storePath });

      expect(() => service.upsertRecord(makeRecord({ id: 'mr_failed_write' }))).toThrow();
      expect(service.listRecordsForUser('phone_13800000000')).toEqual({
        list: [],
        total: 0,
      });
    } finally {
      warnSpy.mockRestore();
      fs.rmSync(dir, { force: true });
    }
  });

  test('ignores malformed persisted records and unknown statuses', () => {
    const { dir, storePath } = createTempStorePath();
    try {
      fs.mkdirSync(path.dirname(storePath), { recursive: true });
      fs.writeFileSync(storePath, JSON.stringify([
        makeRecord({ id: 'mr_valid' }),
        { id: 'mr_missing_owner', title: '缺少归属' },
        makeRecord({ id: 'mr_unknown_status', status: 'pending' }),
        makeRecord({ id: 'mr_unknown_type', type: 'unknown_type' }),
      ], null, 2), 'utf8');

      const service = new MedicalRecordService({ storePath });
      const result = service.listRecordsForUser('phone_13800000000');

      expect(result).toEqual({
        list: [
          {
            id: 'mr_valid',
            title: '胃痛记录',
            type: 'symptom',
            occurredAt: '2026-06-30T08:00:00.000Z',
            status: 'confirmed',
            allowConsultationReference: true,
          },
        ],
        total: 1,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('requires purpose-specific consent before creating a medical record draft', async () => {
    const { dir, storePath, draftStorePath, consentStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });

      await expect(service.createDraftForUser('phone_13800000000', {
        consentId: 'mrc_missing',
        sourceType: 'text',
        text: '最近三天饭后胃痛',
      })).rejects.toThrow('Missing valid medical record consent');

      const consent = service.createConsentForUser('phone_13800000000', {
        purpose: 'medical_record_draft',
        scope: ['create', 'ai整理'],
        noticeVersion: '2026-07-02',
      });

      const draft = await service.createDraftForUser('phone_13800000000', {
        consentId: consent.id,
        sourceType: 'text',
        text: '最近三天饭后胃痛，医生说可能是胃炎，开了药。',
      });

      expect(draft).toMatchObject({
        status: 'draft',
        sourceType: 'text',
        type: 'symptom',
        mainIssue: expect.stringContaining('胃痛'),
        consent: {
          id: consent.id,
          purpose: 'medical_record_draft',
        },
      });
      expect(draft.id).toMatch(/^mrd_/);
      expect(JSON.stringify(draft)).not.toContain('phone_13800000000');
      expect(service.listRecordsForUser('phone_13800000000')).toEqual({ list: [], total: 0 });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('persists draft and consent stores separately from confirmed records', async () => {
    const { dir, storePath, draftStorePath, consentStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });
      const consent = service.createConsentForUser('phone_13800000000', {
        purpose: 'medical_record_draft',
        scope: ['create'],
      });
      const created = await service.createDraftForUser('phone_13800000000', {
        consentId: consent.id,
        sourceType: 'manual',
        manualFields: {
          type: 'unknown',
          title: '手动记录',
          symptoms: ['胃痛', '胃痛', '反酸'],
        },
      });

      const reloaded = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });
      const draft = reloaded.getDraftForUser('phone_13800000000', created.id);

      expect(draft).toMatchObject({
        id: created.id,
        status: 'draft',
        sourceType: 'manual',
        title: '手动记录',
        type: 'symptom',
        symptoms: ['胃痛', '反酸'],
      });
      expect(draft.fieldsNeedingConfirmation).toContain('type');
      expect(reloaded.listRecordsForUser('phone_13800000000').total).toBe(0);
      expect(JSON.stringify(draft)).not.toContain('phone_13800000000');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('confirms a draft into a persisted HealthEventRecord and removes the draft', async () => {
    const { dir, storePath, draftStorePath, consentStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });
      const consent = service.createConsentForUser('phone_13800000000', {
        purpose: 'medical_record_draft',
        scope: ['create', 'ai整理'],
      });
      const draft = await service.createDraftForUser('phone_13800000000', {
        consentId: consent.id,
        sourceType: 'text',
        text: '最近三天饭后胃痛，医生说可能是胃炎，建议清淡饮食。',
      });

      const record = service.confirmDraftForUser('phone_13800000000', draft.id, {
        title: '饭后胃痛复盘',
        type: 'visit',
        occurredAt: '2026-07-02T09:30',
        mainIssue: '饭后胃痛',
        symptoms: ['胃痛', '反酸'],
        severity: '轻度',
        duration: '三天',
        diagnosis: '可能胃炎',
        doctorAdvice: '清淡饮食，必要时复诊',
        aiSummary: draft.aiSummary,
        aiTags: ['胃痛', '胃炎'],
        consultationReferenceNotes: '后续咨询关注胃痛频率和诱因',
        allowConsultationReference: false,
      });

      expect(record).toMatchObject({
        title: '饭后胃痛复盘',
        type: 'visit',
        status: 'confirmed',
        allowConsultationReference: false,
        mainIssue: '饭后胃痛',
        symptoms: ['胃痛', '反酸'],
        severity: '轻度',
        duration: '三天',
        diagnosis: '可能胃炎',
        doctorAdvice: '清淡饮食，必要时复诊',
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create', 'ai整理'],
        },
        sourceLabels: expect.objectContaining({
          title: 'user',
          type: 'user',
          diagnosis: 'user',
          doctorAdvice: 'doctor',
        }),
      });
      expect(record.id).toMatch(/^mr_/);
      expect(record.confirmedAt).toBeTruthy();
      expect(JSON.stringify(record)).not.toContain('phone_13800000000');
      expect(service.getDraftForUser('phone_13800000000', draft.id)).toBeNull();
      expect(service.listRecordsForUser('phone_13800000000')).toEqual({
        list: [
          {
            id: record.id,
            title: '饭后胃痛复盘',
            type: 'visit',
            occurredAt: '2026-07-02T09:30',
            status: 'confirmed',
            allowConsultationReference: false,
          },
        ],
        total: 1,
      });

      const reloaded = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });
      expect(reloaded.getRecordForUser('phone_13800000000', record.id)).toMatchObject({
        id: record.id,
        title: '饭后胃痛复盘',
        status: 'confirmed',
      });
      expect(reloaded.getDraftForUser('phone_13800000000', draft.id)).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('does not let another user confirm someone else draft', async () => {
    const { dir, storePath, draftStorePath, consentStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });
      const consent = service.createConsentForUser('phone_13800000000', {
        purpose: 'medical_record_draft',
        scope: ['create'],
      });
      const draft = await service.createDraftForUser('phone_13800000000', {
        consentId: consent.id,
        sourceType: 'manual',
        manualFields: {
          title: '敏感草稿',
          type: 'symptom',
        },
      });

      expect(() => service.confirmDraftForUser('phone_13900000000', draft.id, {
        title: '越权保存',
      })).toThrow('Medical record draft not found');
      expect(service.listRecordsForUser('phone_13900000000')).toEqual({ list: [], total: 0 });
      expect(service.getDraftForUser('phone_13800000000', draft.id)).toMatchObject({
        id: draft.id,
        title: '敏感草稿',
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('updates an owned visible record and preserves source labels without exposing userId', () => {
    const { dir, storePath, draftStorePath, consentStorePath, tombstoneStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath, tombstoneStorePath });
      service.seedForTest([
        makeRecord({
          id: 'mr_edit',
          title: '原始胃痛记录',
          mainIssue: '饭后胃痛',
          diagnosis: '胃炎待排',
          symptoms: ['胃痛'],
          sourceLabels: {
            diagnosis: 'doctor',
          },
        }),
      ]);

      const updated = service.updateRecordForUser('phone_13800000000', 'mr_edit', {
        title: '更新后的胃痛记录',
        allowConsultationReference: false,
        symptoms: ['胃痛', '反酸'],
        diagnosis: '',
        doctorAdvice: '清淡饮食，必要时复诊',
        aiSummary: '用户补充了反酸症状',
      });

      expect(updated).toMatchObject({
        id: 'mr_edit',
        title: '更新后的胃痛记录',
        status: 'confirmed',
        allowConsultationReference: false,
        symptoms: ['胃痛', '反酸'],
        doctorAdvice: '清淡饮食，必要时复诊',
        aiSummary: '用户补充了反酸症状',
        sourceLabels: expect.objectContaining({
          title: 'user',
          symptoms: 'user',
          diagnosis: 'user',
          doctorAdvice: 'doctor',
          aiSummary: 'user',
        }),
      });
      expect(updated.diagnosis).toBeUndefined();
      expect(JSON.stringify(updated)).not.toContain('phone_13800000000');
      expect(() => service.updateRecordForUser('phone_13900000000', 'mr_edit', {
        title: '越权编辑',
      })).toThrow('Medical record not found');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('archives an owned confirmed record while keeping its consultation reference toggle', () => {
    const { dir, storePath, draftStorePath, consentStorePath, tombstoneStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath, tombstoneStorePath });
      service.seedForTest([
        makeRecord({
          id: 'mr_archive',
          allowConsultationReference: true,
        }),
      ]);

      const archived = service.archiveRecordForUser('phone_13800000000', 'mr_archive');

      expect(archived).toMatchObject({
        id: 'mr_archive',
        status: 'archived',
        allowConsultationReference: true,
      });
      expect(archived.archivedAt).toBeTruthy();
      expect(service.listRecordsForUser('phone_13800000000')).toMatchObject({
        list: [
          {
            id: 'mr_archive',
            status: 'archived',
            allowConsultationReference: true,
          },
        ],
        total: 1,
      });
      expect(() => service.archiveRecordForUser('phone_13900000000', 'mr_archive')).toThrow('Medical record not found');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('toggles consultation reference with ownership and consent checks', () => {
    const { dir, storePath, draftStorePath, consentStorePath, tombstoneStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath, tombstoneStorePath });
      service.seedForTest([
        makeRecord({
          id: 'mr_reference',
          allowConsultationReference: true,
          consent: {
            purpose: 'medical_record_draft',
            scope: ['create'],
            grantedAt: '2026-07-01T08:00:00.000Z',
          },
        }),
        makeRecord({
          id: 'mr_reference_no_consent',
          allowConsultationReference: false,
        }),
      ]);

      const disabled = service.setConsultationReferenceForUser('phone_13800000000', 'mr_reference', false);

      expect(disabled).toMatchObject({
        id: 'mr_reference',
        allowConsultationReference: false,
      });
      expect(service.listConsultationReferenceRecordsForUser('phone_13800000000')).toEqual([]);

      const enabled = service.setConsultationReferenceForUser('phone_13800000000', 'mr_reference', true);
      expect(enabled).toMatchObject({
        id: 'mr_reference',
        allowConsultationReference: true,
      });
      expect(service.listConsultationReferenceRecordsForUser('phone_13800000000')).toMatchObject([
        {
          id: 'mr_reference',
          allowConsultationReference: true,
        },
      ]);
      expect(JSON.stringify(enabled)).not.toContain('phone_13800000000');

      expect(() => service.setConsultationReferenceForUser('phone_13800000000', 'mr_reference_no_consent', true))
        .toThrow('Missing valid medical record consent');
      expect(() => service.setConsultationReferenceForUser('phone_13900000000', 'mr_reference', false))
        .toThrow('Medical record not found');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('returns only reference-enabled confirmed or archived records for future consultation context', () => {
    medicalRecordService.seedForTest([
      makeRecord({
        id: 'mr_enabled_confirmed',
        title: '可引用确认记录',
        occurredAt: '2026-07-02T08:00:00.000Z',
        allowConsultationReference: true,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
      makeRecord({
        id: 'mr_enabled_archived',
        title: '可引用归档记录',
        occurredAt: '2026-07-03T08:00:00.000Z',
        status: 'archived',
        allowConsultationReference: true,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
      makeRecord({
        id: 'mr_disabled',
        title: '关闭引用记录',
        allowConsultationReference: false,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
      makeRecord({
        id: 'mr_draft',
        title: '草稿记录',
        status: 'draft',
        allowConsultationReference: true,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
      makeRecord({
        id: 'mr_deleted',
        title: '删除记录',
        status: 'deleted',
        allowConsultationReference: true,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
      makeRecord({
        id: 'mr_no_consent',
        title: '缺少授权记录',
        allowConsultationReference: true,
      }),
      makeRecord({
        id: 'mr_other_user',
        userId: 'phone_13900000000',
        title: '其他用户记录',
        allowConsultationReference: true,
        consent: {
          purpose: 'medical_record_draft',
          scope: ['create'],
          grantedAt: '2026-07-01T08:00:00.000Z',
        },
      }),
    ]);

    const records = medicalRecordService.listConsultationReferenceRecordsForUser('phone_13800000000');

    expect(records.map(record => record.id)).toEqual([
      'mr_enabled_archived',
      'mr_enabled_confirmed',
    ]);
    expect(JSON.stringify(records)).not.toContain('phone_');
    expect(JSON.stringify(records)).not.toContain('关闭引用记录');
    expect(JSON.stringify(records)).not.toContain('草稿记录');
    expect(JSON.stringify(records)).not.toContain('删除记录');
    expect(JSON.stringify(records)).not.toContain('缺少授权记录');
    expect(JSON.stringify(records)).not.toContain('其他用户记录');
  });

  test('deletes a record from user-visible queries and persists a 180-day audit-minimal tombstone', () => {
    const { dir, storePath, draftStorePath, consentStorePath, tombstoneStorePath } = createTempStorePath();
    try {
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath, tombstoneStorePath });
      service.seedForTest([
        makeRecord({
          id: 'mr_delete',
          title: '删除前敏感标题',
          diagnosis: '删除后不可返回的诊断',
          aiSummary: '删除后不可用于后续上下文',
        }),
      ]);

      service.deleteRecordForUser('phone_13800000000', 'mr_delete');

      expect(service.getRecordForUser('phone_13800000000', 'mr_delete')).toBeNull();
      expect(service.listRecordsForUser('phone_13800000000')).toEqual({ list: [], total: 0 });
      const tombstones = service.getTombstonesForTest();
      expect(tombstones).toHaveLength(1);
      expect(tombstones[0]).toMatchObject({
        recordId: 'mr_delete',
        userId: 'phone_13800000000',
        reason: 'user_deleted',
      });
      const retentionDays = (
        Date.parse(tombstones[0].expiresAt) - Date.parse(tombstones[0].deletedAt)
      ) / (24 * 60 * 60 * 1000);
      expect(retentionDays).toBe(180);
      expect(JSON.stringify(tombstones[0])).not.toContain('删除前敏感标题');
      expect(JSON.stringify(tombstones[0])).not.toContain('删除后不可返回的诊断');
      expect(JSON.stringify(tombstones[0])).not.toContain('删除后不可用于后续上下文');

      const persistedRecords = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      expect(persistedRecords).toHaveLength(1);
      expect(persistedRecords[0]).toMatchObject({
        id: 'mr_delete',
        status: 'deleted',
        title: '已删除病历',
        allowConsultationReference: false,
      });
      expect(JSON.stringify(persistedRecords[0])).not.toContain('删除前敏感标题');
      expect(JSON.stringify(persistedRecords[0])).not.toContain('删除后不可返回的诊断');
      expect(JSON.stringify(persistedRecords[0])).not.toContain('删除后不可用于后续上下文');

      const persistedTombstones = JSON.parse(fs.readFileSync(tombstoneStorePath, 'utf8'));
      expect(persistedTombstones).toEqual(tombstones);
      const reloaded = new MedicalRecordService({ storePath, draftStorePath, consentStorePath, tombstoneStorePath });
      expect(reloaded.getRecordForUser('phone_13800000000', 'mr_delete')).toBeNull();
      expect(reloaded.getTombstonesForTest()).toEqual(tombstones);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('links owned report analysis by reportId without exposing another user report', async () => {
    const { dir, storePath, draftStorePath, consentStorePath } = createTempStorePath();
    const getReportSpy = jest.spyOn(reportService, 'getReport');
    try {
      getReportSpy.mockImplementation(async reportId => {
        if (reportId === 'report_owned') {
          return {
            id: 'report_owned',
            userId: 'phone_13800000000',
            uploadTime: new Date('2026-07-01T08:00:00.000Z'),
            indicators: [
              {
                name: '空腹血糖',
                value: '6.5',
                unit: 'mmol/L',
                referenceRange: '3.9-6.1',
                isAnomaly: true,
                severity: 'slight',
                suggestion: '建议复查空腹血糖',
              },
            ],
            anomalyCount: 1,
            aiAnalysis: '血糖略高，建议结合医生评估。',
            extractedText: '检查报告文字',
            status: 'parsed',
          };
        }
        if (reportId === 'report_other') {
          return {
            id: 'report_other',
            userId: 'phone_13900000000',
            uploadTime: new Date('2026-07-01T08:00:00.000Z'),
            indicators: [],
            anomalyCount: 0,
            status: 'parsed',
          };
        }
        return null;
      });
      const service = new MedicalRecordService({ storePath, draftStorePath, consentStorePath });
      const consent = service.createConsentForUser('phone_13800000000', {
        purpose: 'medical_record_draft',
        scope: ['create', 'report'],
      });

      const draft = await service.createDraftForUser('phone_13800000000', {
        consentId: consent.id,
        sourceType: 'report',
        reportId: 'report_owned',
      });

      expect(draft).toMatchObject({
        sourceType: 'report',
        type: 'report',
        linkedReportIds: ['report_owned'],
        sourceLabels: expect.objectContaining({
          linkedReportIds: 'report',
          aiSummary: 'report',
        }),
      });
      expect(draft.aiSummary).toContain('血糖略高');
      await expect(service.createDraftForUser('phone_13800000000', {
        consentId: consent.id,
        sourceType: 'report',
        reportId: 'report_other',
      })).rejects.toThrow('Report not found');
    } finally {
      getReportSpy.mockRestore();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
