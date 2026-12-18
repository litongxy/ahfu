import type { HealthReport } from './report.model';
import {
  CreateMedicalRecordDraftInput,
  MedicalRecordDraft,
  MedicalRecordFieldSource,
  MedicalRecordMedication,
  MedicalRecordType,
} from './medical-record.model';

const VALID_TYPES = new Set<MedicalRecordType>(['symptom', 'visit', 'medication', 'report', 'ai_summary']);

export interface DraftSuggestion {
  title: string;
  type: MedicalRecordType;
  occurredAt: string;
  mainIssue?: string;
  description?: string;
  symptoms?: string[];
  diagnosis?: string;
  medications?: MedicalRecordMedication[];
  linkedReportIds?: string[];
  aiSummary?: string;
  aiTags?: string[];
  consultationReferenceNotes?: string;
  fieldsNeedingConfirmation?: string[];
  sourceLabels?: Partial<Record<string, MedicalRecordFieldSource>>;
}

function nowIso(): string {
  return new Date().toISOString();
}

function compactText(value: unknown, limit = 120): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const normalized = value.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return undefined;
  }

  return normalized.length > limit ? `${normalized.slice(0, limit)}...` : normalized;
}

function normalizeStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const normalized = Array.from(new Set(
    value
      .map(item => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
  ));

  return normalized.length > 0 ? normalized : undefined;
}

function normalizeType(value: unknown): MedicalRecordType {
  return VALID_TYPES.has(value as MedicalRecordType) ? value as MedicalRecordType : 'symptom';
}

function inferTypeFromText(text: string): MedicalRecordType {
  if (/胃痛|反酸|发热|咳嗽|头痛|胸闷|腹泻|乏力|失眠|不舒服|疼/.test(text)) {
    return 'symptom';
  }
  if (/报告|检查|体检|血糖|尿酸|指标/.test(text)) {
    return 'report';
  }
  if (/服用|用药|开了药|剂量|每日|每天/.test(text)) {
    return 'medication';
  }
  if (/复诊|就诊|门诊|医生|医院|科/.test(text)) {
    return 'visit';
  }
  if (/总结|整理/.test(text)) {
    return 'ai_summary';
  }
  return 'symptom';
}

function extractSymptoms(text: string): string[] | undefined {
  const candidates = ['胃痛', '反酸', '发热', '咳嗽', '头痛', '胸闷', '腹泻', '乏力', '失眠'];
  const found = candidates.filter(item => text.includes(item));
  return found.length > 0 ? found : undefined;
}

function extractDiagnosis(text: string): string | undefined {
  const match = text.match(/(?:诊断|医生说|考虑|可能是|提示)(?:为|是|：|:)?([^，。；;]{2,30})/);
  if (!match) {
    return undefined;
  }
  return compactText(match[1], 40);
}

function titleFromText(text: string, fallbackType: MedicalRecordType): string {
  const symptom = extractSymptoms(text)?.[0];
  if (symptom) {
    return `${symptom}记录`;
  }

  if (fallbackType === 'report') {
    return '检查报告记录';
  }
  if (fallbackType === 'medication') {
    return '用药记录';
  }
  if (fallbackType === 'visit') {
    return '就诊记录';
  }
  if (fallbackType === 'ai_summary') {
    return 'AI 总结记录';
  }

  return '健康事件草稿';
}

function createNotes(type: MedicalRecordType): string {
  if (type === 'report') {
    return '后续咨询可结合报告异常项、复查建议和用户当前症状继续询问。';
  }
  if (type === 'medication') {
    return '后续咨询可询问用药名称、剂量、频率、疗效和不良反应。';
  }
  if (type === 'visit') {
    return '后续咨询可询问就诊科室、医生建议、诊断依据和复查安排。';
  }
  return '后续咨询可询问症状部位、持续时间、诱因、缓解因素和红旗症状。';
}

export class MedicalRecordAiService {
  buildDraftSuggestion(
    input: CreateMedicalRecordDraftInput,
    report?: HealthReport | null
  ): DraftSuggestion {
    if (input.sourceType === 'report' && report) {
      return this.buildReportDraftSuggestion(report);
    }

    const manual = input.manualFields || {};
    const text = compactText(input.text, 1000) || '';
    const manualTypeProvided = typeof manual.type === 'string' && VALID_TYPES.has(manual.type as MedicalRecordType);
    const inferredType = manualTypeProvided ? manual.type as MedicalRecordType : (text ? inferTypeFromText(text) : 'symptom');
    const type = normalizeType(inferredType);
    const fieldsNeedingConfirmation = new Set<string>();
    if (manual.type && !manualTypeProvided) {
      fieldsNeedingConfirmation.add('type');
    }
    if (!manual.occurredAt) {
      fieldsNeedingConfirmation.add('occurredAt');
    }

    const symptoms = normalizeStringArray(manual.symptoms) || extractSymptoms(text);
    const diagnosis = compactText(manual.diagnosis, 80) || extractDiagnosis(text);
    const mainIssue = compactText(manual.mainIssue, 100) || symptoms?.[0] || compactText(text, 80);
    const title = compactText(manual.title, 60) || (text ? titleFromText(text, type) : '手动病历草稿');
    const description = compactText(manual.description, 800) || (text || undefined);

    const sourceLabels: Partial<Record<string, MedicalRecordFieldSource>> = {
      title: manual.title ? 'user' : 'ai',
      type: manualTypeProvided ? 'user' : 'ai',
      mainIssue: manual.mainIssue ? 'user' : 'ai',
    };
    if (diagnosis) {
      sourceLabels.diagnosis = manual.diagnosis ? 'user' : 'doctor';
    }
    if (symptoms) {
      sourceLabels.symptoms = manual.symptoms ? 'user' : 'ai';
    }

    return {
      title,
      type,
      occurredAt: compactText(manual.occurredAt, 40) || nowIso(),
      mainIssue,
      description,
      symptoms,
      diagnosis,
      medications: Array.isArray(manual.medications) ? manual.medications : undefined,
      aiSummary: compactText(manual.aiSummary, 600) || (text ? `根据用户输入整理：${compactText(text, 160)}` : undefined),
      aiTags: normalizeStringArray(manual.aiTags) || symptoms,
      consultationReferenceNotes: compactText(manual.consultationReferenceNotes, 300) || createNotes(type),
      fieldsNeedingConfirmation: Array.from(fieldsNeedingConfirmation),
      sourceLabels,
    };
  }

  private buildReportDraftSuggestion(report: HealthReport): DraftSuggestion {
    const anomalyNames = report.indicators
      .filter(item => item.isAnomaly)
      .slice(0, 5)
      .map(item => item.name);
    const summary = compactText(report.aiAnalysis || report.analysisResult, 600);
    const title = report.originalName ? `检查报告：${compactText(report.originalName, 40)}` : '检查报告记录';
    const tags = anomalyNames.length > 0 ? anomalyNames : ['检查报告'];

    return {
      title,
      type: 'report',
      occurredAt: report.uploadTime instanceof Date ? report.uploadTime.toISOString() : nowIso(),
      mainIssue: anomalyNames.length > 0 ? `报告提示需关注：${anomalyNames.join('、')}` : '检查报告已上传',
      description: compactText(report.extractedText, 800),
      linkedReportIds: [report.id],
      aiSummary: summary || '已关联检查报告分析，请在保存前确认报告内容。',
      aiTags: tags,
      consultationReferenceNotes: '后续咨询可结合报告异常项、AI 分析和用户当前症状继续询问。',
      fieldsNeedingConfirmation: ['title', 'occurredAt', 'aiSummary'],
      sourceLabels: {
        title: 'report',
        type: 'report',
        occurredAt: 'report',
        mainIssue: 'report',
        description: 'report',
        linkedReportIds: 'report',
        aiSummary: 'report',
        aiTags: 'report',
        consultationReferenceNotes: 'ai',
      },
    };
  }
}

export const medicalRecordAiService = new MedicalRecordAiService();
