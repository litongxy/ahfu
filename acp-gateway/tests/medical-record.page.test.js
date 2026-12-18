const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repoRoot = path.resolve(__dirname, '..', '..');
const pagePath = path.join(repoRoot, 'pages/medical-records/index.html');
const createPagePath = path.join(repoRoot, 'pages/medical-records/create.html');
const detailPagePath = path.join(repoRoot, 'pages/medical-records/detail.html');
const workerBuildPath = path.join(repoRoot, 'scripts/build-cloudflare-worker.mjs');

function extractInlineScript(html) {
  const match = html.match(/<script>\n([\s\S]*?)\n  <\/script>/);
  if (!match) {
    throw new Error('medical records page inline script not found');
  }
  return match[1];
}

function extractInlineScriptFromFile(filePath) {
  return extractInlineScript(fs.readFileSync(filePath, 'utf8'));
}

function createElementStub() {
  return {
    hidden: false,
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    dataset: {},
    classList: {
      add: jest.fn(),
      remove: jest.fn(),
      toggle: jest.fn(),
    },
    addEventListener: jest.fn(),
  };
}

function runMedicalRecordsPage(authOverrides) {
  const script = extractInlineScript(fs.readFileSync(pagePath, 'utf8'));
  const elements = new Map();
  const getElementById = jest.fn(id => {
    if (!elements.has(id)) {
      elements.set(id, createElementStub());
    }
    return elements.get(id);
  });
  const referenceButtons = [];
  const querySelectorAll = jest.fn(selector => {
    if (selector === '[data-reference-record-id]') {
      return referenceButtons;
    }
    return [];
  });
  const fetchWithAuth = jest.fn();
  const clearToken = jest.fn();

  const context = {
    console: {
      error: jest.fn(),
      warn: jest.fn(),
      log: jest.fn(),
    },
    document: {
      getElementById,
      querySelectorAll,
    },
    window: {
      history: { length: 1, back: jest.fn() },
      location: {
        pathname: '/pages/medical-records/index.html',
        search: '',
        hash: '',
        href: '',
      },
      AcpAuth: {
        isLoggedInInCurrentEnvironment: jest.fn(() => false),
        isMiniProgramEnvironment: jest.fn(() => false),
        fetchWithAuth,
        clearToken,
        ...(authOverrides || {}),
      },
    },
  };
  context.global = context;

  vm.createContext(context);
  vm.runInContext(script, context);

  return {
    context,
    elements,
    referenceButtons,
    fetchWithAuth,
    clearToken,
  };
}

function runMedicalRecordCreatePage(authOverrides) {
  const script = extractInlineScriptFromFile(createPagePath);
  const elements = new Map();
  const getElementById = jest.fn(id => {
    if (!elements.has(id)) {
      elements.set(id, createElementStub());
    }
    return elements.get(id);
  });
  const querySelectorAll = jest.fn(() => []);
  const fetchWithAuth = jest.fn();
  const clearToken = jest.fn();

  const context = {
    FormData: class FormData {
      append() {}
    },
    console: {
      error: jest.fn(),
      warn: jest.fn(),
      log: jest.fn(),
    },
    document: {
      getElementById,
      querySelectorAll,
    },
    window: {
      history: { length: 1, back: jest.fn() },
      location: {
        pathname: '/pages/medical-records/create.html',
        search: '',
        hash: '',
        href: '',
      },
      AcpAuth: {
        isLoggedInInCurrentEnvironment: jest.fn(() => false),
        isMiniProgramEnvironment: jest.fn(() => false),
        fetchWithAuth,
        clearToken,
        ...(authOverrides || {}),
      },
    },
  };
  context.global = context;

  vm.createContext(context);
  vm.runInContext(script, context);

  return {
    context,
    elements,
    fetchWithAuth,
    clearToken,
  };
}

function runMedicalRecordDetailPage(authOverrides) {
  const script = extractInlineScriptFromFile(detailPagePath);
  const elements = new Map();
  const getElementById = jest.fn(id => {
    if (!elements.has(id)) {
      elements.set(id, createElementStub());
    }
    return elements.get(id);
  });
  const fetchWithAuth = jest.fn();
  const clearToken = jest.fn();
  const confirm = jest.fn(() => true);
  const listeners = new Map();
  const originalGetElementById = getElementById;
  const getElementByIdWithListeners = jest.fn(id => {
    const element = originalGetElementById(id);
    element.addEventListener = jest.fn((event, handler) => {
      listeners.set(`${id}:${event}`, handler);
    });
    return element;
  });

  const context = {
    console: {
      error: jest.fn(),
      warn: jest.fn(),
      log: jest.fn(),
    },
    document: {
      getElementById: getElementByIdWithListeners,
    },
    window: {
      confirm,
      history: { length: 1, back: jest.fn() },
      location: {
        pathname: '/pages/medical-records/detail.html',
        search: '?recordId=mr_page_detail',
        hash: '',
        href: '',
      },
      AcpAuth: {
        isLoggedInInCurrentEnvironment: jest.fn(() => false),
        isMiniProgramEnvironment: jest.fn(() => false),
        fetchWithAuth,
        clearToken,
        ...(authOverrides || {}),
      },
    },
  };
  context.global = context;

  vm.createContext(context);
  vm.runInContext(script, context);

  return {
    context,
    elements,
    listeners,
    fetchWithAuth,
    clearToken,
    confirm,
  };
}

describe('medical records H5 page auth behavior', () => {
  test('redirects unauthenticated H5 users before fetching records', () => {
    const { context, fetchWithAuth } = runMedicalRecordsPage();

    expect(fetchWithAuth).not.toHaveBeenCalled();
    expect(context.window.location.href).toBe(
      '/pages/login/index.html?redirect=%2Fpages%2Fmedical-records%2Findex.html'
    );
  });

  test('shows miniprogram auth-pending state before fetching records', () => {
    const { elements, fetchWithAuth } = runMedicalRecordsPage({
      isMiniProgramEnvironment: jest.fn(() => true),
    });

    expect(fetchWithAuth).not.toHaveBeenCalled();
    expect(elements.get('recordList').innerHTML).toContain('小程序自动登录还没有完成');
  });

  test('handles server-side auth rejection by clearing token and redirecting', async () => {
    const fetchWithAuth = jest.fn(() => Promise.resolve({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ code: 401, message: '请先登录' }),
    }));
    const clearToken = jest.fn();

    const { context } = runMedicalRecordsPage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
      clearToken,
    });

    await context.window.__MedicalRecordsPage.loadRecords();

    expect(clearToken).toHaveBeenCalled();
    expect(context.window.location.href).toBe(
      '/pages/login/index.html?redirect=%2Fpages%2Fmedical-records%2Findex.html'
    );
  });

  test('shows an enabled create entry that opens the create page', () => {
    const html = fs.readFileSync(pagePath, 'utf8');

    expect(html).toContain('/pages/medical-records/create.html');
    expect(html).toContain('新增病历');
    expect(html).not.toContain('新增病历即将开放');
  });

  test('renders list items as links to the medical record detail page', () => {
    const html = fs.readFileSync(pagePath, 'utf8');

    expect(html).toContain('/pages/medical-records/detail.html?recordId=');
    expect(html).toContain('encodeURIComponent(record.id)');
  });

  test('updates consultation reference from the list page through the dedicated endpoint', async () => {
    const { context, fetchWithAuth } = runMedicalRecordsPage();
    fetchWithAuth.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        code: 0,
        data: {
          record: {
            id: 'mr_page_reference',
            allowConsultationReference: false,
          },
        },
      }),
    });

    const record = await context.window.__MedicalRecordsPage.updateConsultationReference('mr_page_reference', false);

    expect(fetchWithAuth).toHaveBeenCalledWith('/acp/medical-records/mr_page_reference/consultation-reference', expect.objectContaining({
      method: 'PUT',
    }));
    const body = JSON.parse(fetchWithAuth.mock.calls[0][1].body);
    expect(body).toEqual({
      allowConsultationReference: false,
    });
    expect(record).toMatchObject({
      id: 'mr_page_reference',
      allowConsultationReference: false,
    });
  });
});

describe('medical record create H5 page behavior', () => {
  test('redirects unauthenticated users before consent or draft requests', () => {
    const { context, fetchWithAuth } = runMedicalRecordCreatePage();

    expect(fetchWithAuth).not.toHaveBeenCalled();
    expect(context.window.location.href).toBe(
      '/pages/login/index.html?redirect=%2Fpages%2Fmedical-records%2Fcreate.html'
    );
  });

  test('records server-side consent before creating a manual draft', async () => {
    const fetchWithAuth = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            consent: {
              id: 'mrc_page_test',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            draft: {
              id: 'mrd_page_test',
              status: 'draft',
              sourceType: 'manual',
              title: '手动记录',
              type: 'symptom',
            },
          },
        }),
      });
    const { context, elements } = runMedicalRecordCreatePage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
    });

    elements.get('titleInput').value = '手动记录';
    elements.get('typeSelect').value = 'symptom';
    elements.get('mainIssueInput').value = '饭后胃痛';
    elements.get('symptomsInput').value = '胃痛，反酸';

    await context.window.__MedicalRecordCreatePage.createManualDraft();

    expect(fetchWithAuth).toHaveBeenNthCalledWith(1, '/acp/medical-records/consents', expect.objectContaining({
      method: 'POST',
    }));
    expect(fetchWithAuth).toHaveBeenNthCalledWith(2, '/acp/medical-records/drafts', expect.objectContaining({
      method: 'POST',
    }));
    const draftBody = JSON.parse(fetchWithAuth.mock.calls[1][1].body);
    expect(draftBody).toMatchObject({
      consentId: 'mrc_page_test',
      sourceType: 'manual',
      manualFields: {
        title: '手动记录',
        type: 'symptom',
        mainIssue: '饭后胃痛',
        symptoms: ['胃痛', '反酸'],
      },
    });
    expect(elements.get('draftPanel').hidden).toBe(false);
    expect(elements.get('draftWarning').textContent).toContain('AI 整理结果仅供辅助');
  });

  test('submits edited draft fields to confirm and save endpoint', async () => {
    const fetchWithAuth = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            consent: {
              id: 'mrc_page_test',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            draft: {
              id: 'mrd_page_test',
              status: 'draft',
              sourceType: 'manual',
              title: '手动记录',
              type: 'symptom',
              occurredAt: '2026-07-02T09:30:00.000Z',
              mainIssue: '饭后胃痛',
              symptoms: ['胃痛'],
              aiSummary: '根据用户输入整理：饭后胃痛',
              aiTags: ['胃痛'],
              consultationReferenceNotes: '关注诱因和持续时间',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_test',
              status: 'confirmed',
            },
          },
        }),
      });
    const { context, elements } = runMedicalRecordCreatePage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
    });

    elements.get('titleInput').value = '手动记录';
    elements.get('typeSelect').value = 'symptom';
    await context.window.__MedicalRecordCreatePage.createManualDraft();

    elements.get('draftTitleInput').value = '确认后的胃痛记录';
    elements.get('draftSymptomsInput').value = '胃痛，反酸';
    elements.get('draftSeverityInput').value = '轻度';
    elements.get('allowReferenceInput').checked = false;

    await context.window.__MedicalRecordCreatePage.confirmDraft();

    expect(fetchWithAuth).toHaveBeenNthCalledWith(3, '/acp/medical-records/drafts/mrd_page_test/confirm', expect.objectContaining({
      method: 'POST',
    }));
    const confirmBody = JSON.parse(fetchWithAuth.mock.calls[2][1].body);
    expect(confirmBody).toMatchObject({
      title: '确认后的胃痛记录',
      type: 'symptom',
      mainIssue: '饭后胃痛',
      symptoms: ['胃痛', '反酸'],
      severity: '轻度',
      aiSummary: '根据用户输入整理：饭后胃痛',
      allowConsultationReference: false,
    });
    expect(context.window.location.href).toBe('/pages/medical-records/index.html');
  });

  test('keeps manual mode and constrained type options available in the page source', () => {
    const html = fs.readFileSync(createPagePath, 'utf8');

    expect(html).toContain('data-mode="manual"');
    expect(html).toContain('data-mode="text"');
    expect(html).toContain('data-mode="report"');
    expect(html).toContain('data-mode="image"');
    expect(html).toContain('value="symptom"');
    expect(html).toContain('value="visit"');
    expect(html).toContain('value="medication"');
    expect(html).toContain('value="report"');
    expect(html).toContain('value="ai_summary"');
    expect(html).toContain('AI 整理结果仅供辅助');
    expect(html).toContain('确认保存为正式病历');
    expect(html).not.toContain('确认保存将在下一阶段开放');
  });
});

describe('medical record detail H5 page behavior', () => {
  test('redirects unauthenticated users before requesting record detail', () => {
    const { context, fetchWithAuth } = runMedicalRecordDetailPage();

    expect(fetchWithAuth).not.toHaveBeenCalled();
    expect(context.window.location.href).toBe(
      '/pages/login/index.html?redirect=%2Fpages%2Fmedical-records%2Fdetail.html%3FrecordId%3Dmr_page_detail'
    );
  });

  test('loads and displays record detail fields, authorization, reports, and system status', async () => {
    const fetchWithAuth = jest.fn(() => Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        code: 0,
        data: {
          record: {
            id: 'mr_page_detail',
            title: '胃痛复诊',
            type: 'visit',
            occurredAt: '2026-07-02T09:30:00.000Z',
            status: 'confirmed',
            allowConsultationReference: true,
            mainIssue: '饭后胃痛',
            symptoms: ['胃痛', '反酸'],
            diagnosis: '慢性胃炎',
            linkedReportIds: ['report_abc'],
            aiSummary: '复诊记录摘要',
            aiTags: ['胃痛'],
            sourceLabels: {
              diagnosis: 'doctor',
              aiSummary: 'ai',
            },
            consent: {
              purpose: 'medical_record_draft',
              scope: ['create'],
              grantedAt: '2026-07-02T08:00:00.000Z',
            },
            createdAt: '2026-07-02T08:10:00.000Z',
            updatedAt: '2026-07-02T09:10:00.000Z',
            confirmedAt: '2026-07-02T09:10:00.000Z',
          },
        },
      }),
    }));

    const { context, elements } = runMedicalRecordDetailPage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
    });

    await context.window.__MedicalRecordDetailPage.initialLoad;

    expect(fetchWithAuth).toHaveBeenCalledWith('/acp/medical-records/mr_page_detail', {});
    expect(elements.get('detailTitle').textContent).toBe('胃痛复诊');
    expect(elements.get('titleInput').value).toBe('胃痛复诊');
    expect(elements.get('typeSelect').value).toBe('visit');
    expect(elements.get('mainIssueInput').value).toBe('饭后胃痛');
    expect(elements.get('symptomsInput').value).toBe('胃痛，反酸');
    expect(elements.get('allowReferenceInput').checked).toBe(true);
    expect(elements.get('reportList').innerHTML).toContain('report_abc');
    expect(elements.get('authorizationStatus').innerHTML).toContain('敏感信息处理授权：已记录');
    expect(elements.get('authorizationStatus').innerHTML).toContain('工作人员摘要授权：默认不可见');
    expect(elements.get('sourceLabels').innerHTML).toContain('医生诊断/建议');
    expect(elements.get('systemStatus').innerHTML).toContain('系统状态');
  });

  test('submits edited fields to the update endpoint and re-renders the returned record', async () => {
    const fetchWithAuth = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_detail',
              title: '胃痛复诊',
              type: 'visit',
              occurredAt: '2026-07-02T09:30:00.000Z',
              status: 'confirmed',
              allowConsultationReference: true,
              symptoms: ['胃痛'],
              createdAt: '2026-07-02T08:10:00.000Z',
              updatedAt: '2026-07-02T09:10:00.000Z',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_detail',
              title: '更新后的胃痛复诊',
              type: 'visit',
              occurredAt: '2026-07-02T09:30:00.000Z',
              status: 'confirmed',
              allowConsultationReference: false,
              symptoms: ['胃痛', '反酸'],
              createdAt: '2026-07-02T08:10:00.000Z',
              updatedAt: '2026-07-02T10:10:00.000Z',
            },
          },
        }),
      });
    const { context, elements } = runMedicalRecordDetailPage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
    });

    await context.window.__MedicalRecordDetailPage.initialLoad;
    elements.get('titleInput').value = '更新后的胃痛复诊';
    elements.get('symptomsInput').value = '胃痛，反酸';
    elements.get('allowReferenceInput').checked = false;

    await context.window.__MedicalRecordDetailPage.saveRecord();

    expect(fetchWithAuth).toHaveBeenNthCalledWith(2, '/acp/medical-records/mr_page_detail', expect.objectContaining({
      method: 'PUT',
    }));
    const body = JSON.parse(fetchWithAuth.mock.calls[1][1].body);
    expect(body).toMatchObject({
      title: '更新后的胃痛复诊',
      symptoms: ['胃痛', '反酸'],
      allowConsultationReference: false,
    });
    expect(elements.get('detailTitle').textContent).toBe('更新后的胃痛复诊');
    expect(elements.get('statusMessage').textContent).toBe('病历已保存。');
  });

  test('updates consultation reference from the detail page through the dedicated endpoint', async () => {
    const fetchWithAuth = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_detail',
              title: '胃痛复诊',
              type: 'visit',
              occurredAt: '2026-07-02T09:30:00.000Z',
              status: 'confirmed',
              allowConsultationReference: true,
              createdAt: '2026-07-02T08:10:00.000Z',
              updatedAt: '2026-07-02T09:10:00.000Z',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_detail',
              title: '胃痛复诊',
              type: 'visit',
              occurredAt: '2026-07-02T09:30:00.000Z',
              status: 'confirmed',
              allowConsultationReference: false,
              createdAt: '2026-07-02T08:10:00.000Z',
              updatedAt: '2026-07-02T10:20:00.000Z',
            },
          },
        }),
      });
    const { context, elements } = runMedicalRecordDetailPage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
    });

    await context.window.__MedicalRecordDetailPage.initialLoad;
    await context.window.__MedicalRecordDetailPage.updateConsultationReference(false);

    expect(fetchWithAuth).toHaveBeenNthCalledWith(2, '/acp/medical-records/mr_page_detail/consultation-reference', expect.objectContaining({
      method: 'PUT',
    }));
    const body = JSON.parse(fetchWithAuth.mock.calls[1][1].body);
    expect(body).toEqual({
      allowConsultationReference: false,
    });
    expect(elements.get('allowReferenceInput').checked).toBe(false);
    expect(elements.get('referenceBadge').textContent).toBe('咨询不参考');
    expect(elements.get('statusMessage').textContent).toBe('已关闭后续咨询参考。');
  });

  test('archives and deletes the current record through dedicated endpoints', async () => {
    const fetchWithAuth = jest.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_detail',
              title: '胃痛复诊',
              type: 'visit',
              occurredAt: '2026-07-02T09:30:00.000Z',
              status: 'confirmed',
              allowConsultationReference: true,
              createdAt: '2026-07-02T08:10:00.000Z',
              updatedAt: '2026-07-02T09:10:00.000Z',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            record: {
              id: 'mr_page_detail',
              title: '胃痛复诊',
              type: 'visit',
              occurredAt: '2026-07-02T09:30:00.000Z',
              status: 'archived',
              allowConsultationReference: true,
              createdAt: '2026-07-02T08:10:00.000Z',
              updatedAt: '2026-07-02T10:10:00.000Z',
              archivedAt: '2026-07-02T10:10:00.000Z',
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          code: 0,
          data: {
            deleted: true,
          },
        }),
      });
    const { context, elements, confirm } = runMedicalRecordDetailPage({
      isLoggedInInCurrentEnvironment: jest.fn(() => true),
      fetchWithAuth,
    });

    await context.window.__MedicalRecordDetailPage.initialLoad;
    await context.window.__MedicalRecordDetailPage.archiveRecord();
    await context.window.__MedicalRecordDetailPage.deleteRecord();

    expect(fetchWithAuth).toHaveBeenNthCalledWith(2, '/acp/medical-records/mr_page_detail/archive', expect.objectContaining({
      method: 'POST',
    }));
    expect(elements.get('statusBadge').textContent).toBe('已归档');
    expect(elements.get('archiveButton').disabled).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(fetchWithAuth).toHaveBeenNthCalledWith(3, '/acp/medical-records/mr_page_detail', expect.objectContaining({
      method: 'DELETE',
    }));
    expect(context.window.location.href).toBe('/pages/medical-records/index.html');
  });
});

describe('medical records Worker packaging', () => {
  test('includes the medical records page route and aliases in the build script', () => {
    const source = fs.readFileSync(workerBuildPath, 'utf8');

    expect(source).toContain('pages/medical-records/index.html');
    expect(source).toContain('route: "/pages/medical-records/index.html"');
    expect(source).toContain('"/medical-records"');
    expect(source).toContain('"/pages/medical-records"');
  });

  test('includes the medical record create page route and aliases in the build script', () => {
    const source = fs.readFileSync(workerBuildPath, 'utf8');

    expect(source).toContain('pages/medical-records/create.html');
    expect(source).toContain('route: "/pages/medical-records/create.html"');
    expect(source).toContain('"/medical-records/create"');
    expect(source).toContain('"/pages/medical-records/create"');
  });

  test('includes the medical record detail page route and aliases in the build script', () => {
    const source = fs.readFileSync(workerBuildPath, 'utf8');

    expect(source).toContain('pages/medical-records/detail.html');
    expect(source).toContain('route: "/pages/medical-records/detail.html"');
    expect(source).toContain('"/medical-records/detail"');
    expect(source).toContain('"/pages/medical-records/detail"');
  });
});
