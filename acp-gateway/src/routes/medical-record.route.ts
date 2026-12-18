import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { AuthTokenClaims } from '../services/auth-token.service';
import { medicalRecordService } from '../services/medical-record.service';

const router = Router();
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(requireAuth);

type RequestWithAuth = Request & { auth?: AuthTokenClaims };

function getAuthenticatedUserId(req: Request, res: Response): string | null {
  const request = req as RequestWithAuth;
  const userId = request.auth?.userId;

  if (!userId) {
    res.status(401).json({
      code: 401,
      message: '请先登录',
    });
    return null;
  }

  return userId;
}

router.get('/', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  res.json({
    code: 0,
    data: medicalRecordService.listRecordsForUser(userId),
  });
});

router.post('/consents', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    const consent = medicalRecordService.createConsentForUser(userId, {
      purpose: req.body?.purpose,
      scope: Array.isArray(req.body?.scope) ? req.body.scope : [],
      noticeVersion: req.body?.noticeVersion,
      expiresAt: req.body?.expiresAt,
    });

    res.json({
      code: 0,
      data: {
        consent,
      },
    });
  } catch (error) {
    res.status(400).json({
      code: 400,
      message: '病历授权记录失败',
    });
  }
});

router.post('/drafts', async (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    const draft = await medicalRecordService.createDraftForUser(userId, {
      consentId: req.body?.consentId,
      sourceType: req.body?.sourceType,
      text: req.body?.text,
      reportId: req.body?.reportId,
      manualFields: req.body?.manualFields,
    });

    res.json({
      code: 0,
      data: {
        draft,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'Report not found') {
      res.status(404).json({
        code: 404,
        message: '报告不存在',
      });
      return;
    }

    res.status(400).json({
      code: 400,
      message: message === 'Missing valid medical record consent'
        ? '请先确认病历敏感信息处理授权'
        : '病历草稿创建失败',
    });
  }
});

router.get('/drafts/:draftId', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  const draft = medicalRecordService.getDraftForUser(userId, req.params.draftId);
  if (!draft) {
    res.status(404).json({
      code: 404,
      message: '病历草稿不存在',
    });
    return;
  }

  res.json({
    code: 0,
    data: {
      draft,
    },
  });
});

router.post('/drafts/:draftId/confirm', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    const record = medicalRecordService.confirmDraftForUser(userId, req.params.draftId, req.body || {});
    res.json({
      code: 0,
      data: {
        record,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'Medical record draft not found') {
      res.status(404).json({
        code: 404,
        message: '病历草稿不存在',
      });
      return;
    }

    res.status(400).json({
      code: 400,
      message: '病历确认保存失败',
    });
  }
});

router.get('/:recordId', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  const record = medicalRecordService.getRecordForUser(userId, req.params.recordId);
  if (!record) {
    res.status(404).json({
      code: 404,
      message: '病历不存在',
    });
    return;
  }

  res.json({
    code: 0,
    data: {
      record,
    },
  });
});

router.put('/:recordId/consultation-reference', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    const record = medicalRecordService.setConsultationReferenceForUser(
      userId,
      req.params.recordId,
      req.body?.allowConsultationReference === true
    );
    res.json({
      code: 0,
      data: {
        record,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'Medical record not found') {
      res.status(404).json({
        code: 404,
        message: '病历不存在',
      });
      return;
    }

    res.status(400).json({
      code: 400,
      message: message === 'Missing valid medical record consent'
        ? '请先确认病历敏感信息处理授权'
        : '病历咨询参考设置失败',
    });
  }
});

router.put('/:recordId', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    const record = medicalRecordService.updateRecordForUser(userId, req.params.recordId, req.body || {});
    res.json({
      code: 0,
      data: {
        record,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'Medical record not found') {
      res.status(404).json({
        code: 404,
        message: '病历不存在',
      });
      return;
    }

    res.status(400).json({
      code: 400,
      message: '病历保存失败',
    });
  }
});

router.post('/:recordId/archive', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    const record = medicalRecordService.archiveRecordForUser(userId, req.params.recordId);
    res.json({
      code: 0,
      data: {
        record,
      },
    });
  } catch (error) {
    res.status(404).json({
      code: 404,
      message: '病历不存在',
    });
  }
});

router.delete('/:recordId', (req: Request, res: Response) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) {
    return;
  }

  try {
    medicalRecordService.deleteRecordForUser(userId, req.params.recordId);
    res.json({
      code: 0,
      data: {
        deleted: true,
      },
    });
  } catch (error) {
    res.status(404).json({
      code: 404,
      message: '病历不存在',
    });
  }
});

export { router as medicalRecordRouter };
