import fs from 'fs';
import path from 'path';
import {
  ConfirmMedicalRecordDraftInput,
  CreateMedicalRecordConsentInput,
  CreateMedicalRecordDraftInput,
  DeletedMedicalRecordTombstone,
  HealthEventRecord,
  MedicalRecordConsentEvidence,
  MedicalRecordConsentDetail,
  MedicalRecordConsentRecord,
  MedicalRecordDetail,
  MedicalRecordDraft,
  MedicalRecordDraftDetail,
  MedicalRecordFieldSource,
  MedicalRecordListItem,
  MedicalRecordListRecord,
  MedicalRecordListResult,
  MedicalRecordMedication,
  MedicalRecordStatus,
  MedicalRecordType,
  UpdateMedicalRecordInput,
} from './medical-record.model';
import { medicalRecordAiService } from './medical-record-ai.service';
import { reportService } from './report.service';

const VISIBLE_STATUSES: MedicalRecordStatus[] = ['draft', 'confirmed', 'archived'];
const VALID_STATUSES = new Set<MedicalRecordStatus>(['draft', 'confirmed', 'archived', 'deleted']);
const VALID_TYPES = new Set<MedicalRecordType>(['symptom', 'visit', 'medication', 'report', 'ai_summary']);
const VALID_FIELD_SOURCES = new Set<MedicalRecordFieldSource>(['user', 'doctor', 'report', 'ai']);
const VALID_DRAFT_SOURCE_TYPES = new Set<MedicalRecordDraft['sourceType']>(['upload', 'report', 'text', 'manual']);
const DRAFT_CONSENT_PURPOSE = 'medical_record_draft';
const TOMBSTONE_RETENTION_DAYS = 180;
const REFERENCE_ELIGIBLE_STATUSES: MedicalRecordStatus[] = ['confirmed', 'archived'];

function getSortTime(record: MedicalRecordListRecord): number {
  const timestamp = Date.parse(record.occurredAt);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function resolveDefaultStorePath(): string {
  const configured = process.env.MEDICAL_RECORD_STORE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  return path.resolve(__dirname, '../../uploads/medical-records/medical-records.json');
}

function resolveDefaultDraftStorePath(): string {
  const configured = process.env.MEDICAL_RECORD_DRAFT_STORE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  return path.resolve(__dirname, '../../uploads/medical-records/medical-record-drafts.json');
}

function resolveDefaultConsentStorePath(): string {
  const configured = process.env.MEDICAL_RECORD_CONSENT_STORE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  return path.resolve(__dirname, '../../uploads/medical-records/medical-record-consents.json');
}

function resolveDefaultTombstoneStorePath(): string {
  const configured = process.env.MEDICAL_RECORD_TOMBSTONE_STORE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }

  return path.resolve(__dirname, '../../uploads/medical-records/medical-record-tombstones.json');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function optionalString(value: unknown): string | undefined {
  return isNonEmptyString(value) ? value : undefined;
}

function optionalStringArray(value: unknown): string[] | undefined {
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

function normalizeMedications(value: unknown): MedicalRecordMedication[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const medications: MedicalRecordMedication[] = [];
  for (const item of value) {
    if (!isObject(item) || !isNonEmptyString(item.name)) {
      continue;
    }

    medications.push({
      name: item.name,
      dose: optionalString(item.dose),
      frequency: optionalString(item.frequency),
      startedAt: optionalString(item.startedAt),
      endedAt: optionalString(item.endedAt),
      effectOrReaction: optionalString(item.effectOrReaction),
    });
  }

  return medications.length > 0 ? medications : undefined;
}

function normalizeSourceLabels(value: unknown): Partial<Record<string, MedicalRecordFieldSource>> | undefined {
  if (!isObject(value)) {
    return undefined;
  }

  const labels: Partial<Record<string, MedicalRecordFieldSource>> = {};
  for (const [field, source] of Object.entries(value)) {
    if (isNonEmptyString(field) && VALID_FIELD_SOURCES.has(source as MedicalRecordFieldSource)) {
      labels[field] = source as MedicalRecordFieldSource;
    }
  }

  return Object.keys(labels).length > 0 ? labels : undefined;
}

function valuesDiffer(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? null) !== JSON.stringify(right ?? null);
}

function markEditedSource(
  labels: Partial<Record<string, MedicalRecordFieldSource>>,
  field: string,
  nextValue: unknown,
  previousValue: unknown,
  source: MedicalRecordFieldSource = 'user'
): void {
  if (valuesDiffer(nextValue, previousValue)) {
    labels[field] = source;
  }
}

function normalizeConfirmType(value: unknown, fallback: MedicalRecordType): MedicalRecordType {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  if (!VALID_TYPES.has(value as MedicalRecordType)) {
    throw new Error('Invalid medical record confirmation');
  }

  return value as MedicalRecordType;
}

function normalizeConsent(value: unknown): MedicalRecordConsentEvidence | undefined {
  if (!isObject(value) || !isNonEmptyString(value.purpose) || !isNonEmptyString(value.grantedAt)) {
    return undefined;
  }

  return {
    purpose: value.purpose,
    scope: optionalStringArray(value.scope) ?? [],
    grantedAt: value.grantedAt,
  };
}

function normalizeConsentRecord(value: unknown): MedicalRecordConsentRecord | null {
  if (!isObject(value) || !isNonEmptyString(value.id) || !isNonEmptyString(value.userId)) {
    return null;
  }

  const consent = normalizeConsent(value);
  if (!consent) {
    return null;
  }

  return {
    id: value.id,
    userId: value.userId,
    purpose: consent.purpose,
    scope: consent.scope,
    grantedAt: consent.grantedAt,
    noticeVersion: optionalString(value.noticeVersion),
    expiresAt: optionalString(value.expiresAt),
    revokedAt: optionalString(value.revokedAt),
  };
}

function hasUsableRecordConsent(record: HealthEventRecord): boolean {
  return Boolean(record.consent && record.consent.purpose && record.consent.grantedAt);
}

function normalizeStoredRecord(value: unknown): HealthEventRecord | null {
  if (!isObject(value)) {
    return null;
  }

  const type = value.type as MedicalRecordType;
  const status = value.status as MedicalRecordStatus;
  if (
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.userId) ||
    !isNonEmptyString(value.title) ||
    !isNonEmptyString(value.occurredAt) ||
    !VALID_TYPES.has(type) ||
    !VALID_STATUSES.has(status) ||
    typeof value.allowConsultationReference !== 'boolean' ||
    !isNonEmptyString(value.createdAt) ||
    !isNonEmptyString(value.updatedAt)
  ) {
    return null;
  }

  return {
    id: value.id,
    userId: value.userId,
    title: value.title,
    type,
    occurredAt: value.occurredAt,
    status,
    allowConsultationReference: value.allowConsultationReference,
    mainIssue: optionalString(value.mainIssue),
    description: optionalString(value.description),
    symptoms: optionalStringArray(value.symptoms),
    severity: optionalString(value.severity),
    duration: optionalString(value.duration),
    diagnosis: optionalString(value.diagnosis),
    visitOrganization: optionalString(value.visitOrganization),
    department: optionalString(value.department),
    doctorAdvice: optionalString(value.doctorAdvice),
    medications: normalizeMedications(value.medications),
    linkedReportIds: optionalStringArray(value.linkedReportIds),
    aiSummary: optionalString(value.aiSummary),
    aiTags: optionalStringArray(value.aiTags),
    consultationReferenceNotes: optionalString(value.consultationReferenceNotes),
    fieldsNeedingConfirmation: optionalStringArray(value.fieldsNeedingConfirmation),
    sourceLabels: normalizeSourceLabels(value.sourceLabels),
    consent: normalizeConsent(value.consent),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    confirmedAt: optionalString(value.confirmedAt),
    archivedAt: optionalString(value.archivedAt),
    deletedAt: optionalString(value.deletedAt),
  };
}

function normalizeTombstone(value: unknown): DeletedMedicalRecordTombstone | null {
  if (
    !isObject(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.recordId) ||
    !isNonEmptyString(value.userId) ||
    !isNonEmptyString(value.deletedAt) ||
    !isNonEmptyString(value.expiresAt)
  ) {
    return null;
  }

  return {
    id: value.id,
    recordId: value.recordId,
    userId: value.userId,
    deletedAt: value.deletedAt,
    expiresAt: value.expiresAt,
    reason: optionalString(value.reason),
  };
}

function cloneRecord(record: HealthEventRecord): HealthEventRecord {
  return JSON.parse(JSON.stringify(record)) as HealthEventRecord;
}

function cloneDraft(draft: MedicalRecordDraft): MedicalRecordDraft {
  return JSON.parse(JSON.stringify(draft)) as MedicalRecordDraft;
}

function cloneConsent(consent: MedicalRecordConsentRecord): MedicalRecordConsentRecord {
  return JSON.parse(JSON.stringify(consent)) as MedicalRecordConsentRecord;
}

function cloneTombstone(tombstone: DeletedMedicalRecordTombstone): DeletedMedicalRecordTombstone {
  return JSON.parse(JSON.stringify(tombstone)) as DeletedMedicalRecordTombstone;
}

function toListItem(record: HealthEventRecord): MedicalRecordListItem {
  return {
    id: record.id,
    title: record.title,
    type: record.type,
    occurredAt: record.occurredAt,
    status: record.status,
    allowConsultationReference: record.allowConsultationReference,
  };
}

function withOptional(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) {
    target[key] = value;
  }
}

function toDetail(record: HealthEventRecord): MedicalRecordDetail {
  const detail: Record<string, unknown> = {
    id: record.id,
    title: record.title,
    type: record.type,
    occurredAt: record.occurredAt,
    status: record.status,
    allowConsultationReference: record.allowConsultationReference,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };

  withOptional(detail, 'mainIssue', record.mainIssue);
  withOptional(detail, 'description', record.description);
  withOptional(detail, 'symptoms', record.symptoms);
  withOptional(detail, 'severity', record.severity);
  withOptional(detail, 'duration', record.duration);
  withOptional(detail, 'diagnosis', record.diagnosis);
  withOptional(detail, 'visitOrganization', record.visitOrganization);
  withOptional(detail, 'department', record.department);
  withOptional(detail, 'doctorAdvice', record.doctorAdvice);
  withOptional(detail, 'medications', record.medications);
  withOptional(detail, 'linkedReportIds', record.linkedReportIds);
  withOptional(detail, 'aiSummary', record.aiSummary);
  withOptional(detail, 'aiTags', record.aiTags);
  withOptional(detail, 'consultationReferenceNotes', record.consultationReferenceNotes);
  withOptional(detail, 'fieldsNeedingConfirmation', record.fieldsNeedingConfirmation);
  withOptional(detail, 'sourceLabels', record.sourceLabels);
  withOptional(detail, 'consent', record.consent);
  withOptional(detail, 'confirmedAt', record.confirmedAt);
  withOptional(detail, 'archivedAt', record.archivedAt);

  return detail as MedicalRecordDetail;
}

function normalizeDraft(value: unknown): MedicalRecordDraft | null {
  if (!isObject(value)) {
    return null;
  }

  const sourceType = value.sourceType as MedicalRecordDraft['sourceType'];
  const type = value.type as MedicalRecordType;
  const consent = normalizeConsent(value.consent);
  const rawConsent = isObject(value.consent) ? value.consent : {};
  if (
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.userId) ||
    !VALID_DRAFT_SOURCE_TYPES.has(sourceType) ||
    value.status !== 'draft' ||
    !isNonEmptyString(value.title) ||
    !VALID_TYPES.has(type) ||
    !isNonEmptyString(value.occurredAt) ||
    !consent ||
    !isNonEmptyString(rawConsent.id) ||
    !isNonEmptyString(value.createdAt) ||
    !isNonEmptyString(value.updatedAt)
  ) {
    return null;
  }

  return {
    id: value.id,
    userId: value.userId,
    sourceType,
    status: 'draft',
    title: value.title,
    type,
    occurredAt: value.occurredAt,
    mainIssue: optionalString(value.mainIssue),
    description: optionalString(value.description),
    symptoms: optionalStringArray(value.symptoms),
    diagnosis: optionalString(value.diagnosis),
    medications: normalizeMedications(value.medications),
    linkedReportIds: optionalStringArray(value.linkedReportIds),
    aiSummary: optionalString(value.aiSummary),
    aiTags: optionalStringArray(value.aiTags),
    consultationReferenceNotes: optionalString(value.consultationReferenceNotes),
    fieldsNeedingConfirmation: optionalStringArray(value.fieldsNeedingConfirmation),
    sourceLabels: normalizeSourceLabels(value.sourceLabels),
    consent: {
      id: rawConsent.id,
      purpose: consent.purpose,
      scope: consent.scope,
      grantedAt: consent.grantedAt,
      noticeVersion: optionalString(rawConsent.noticeVersion),
    },
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function toConsentDetail(consent: MedicalRecordConsentRecord): MedicalRecordConsentDetail {
  const detail: Record<string, unknown> = {
    id: consent.id,
    purpose: consent.purpose,
    scope: consent.scope,
    grantedAt: consent.grantedAt,
  };

  withOptional(detail, 'noticeVersion', consent.noticeVersion);
  withOptional(detail, 'expiresAt', consent.expiresAt);
  withOptional(detail, 'revokedAt', consent.revokedAt);
  return detail as MedicalRecordConsentDetail;
}

function toDraftDetail(draft: MedicalRecordDraft): MedicalRecordDraftDetail {
  const detail: Record<string, unknown> = {
    id: draft.id,
    sourceType: draft.sourceType,
    status: draft.status,
    title: draft.title,
    type: draft.type,
    occurredAt: draft.occurredAt,
    consent: draft.consent,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };

  withOptional(detail, 'mainIssue', draft.mainIssue);
  withOptional(detail, 'description', draft.description);
  withOptional(detail, 'symptoms', draft.symptoms);
  withOptional(detail, 'diagnosis', draft.diagnosis);
  withOptional(detail, 'medications', draft.medications);
  withOptional(detail, 'linkedReportIds', draft.linkedReportIds);
  withOptional(detail, 'aiSummary', draft.aiSummary);
  withOptional(detail, 'aiTags', draft.aiTags);
  withOptional(detail, 'consultationReferenceNotes', draft.consultationReferenceNotes);
  withOptional(detail, 'fieldsNeedingConfirmation', draft.fieldsNeedingConfirmation);
  withOptional(detail, 'sourceLabels', draft.sourceLabels);
  return detail as MedicalRecordDraftDetail;
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface MedicalRecordServiceOptions {
  storePath?: string;
  draftStorePath?: string;
  consentStorePath?: string;
  tombstoneStorePath?: string;
}

export class MedicalRecordService {
  private records: HealthEventRecord[] = [];
  private drafts: MedicalRecordDraft[] = [];
  private consents: MedicalRecordConsentRecord[] = [];
  private tombstones: DeletedMedicalRecordTombstone[] = [];
  private readonly storePath: string;
  private readonly draftStorePath: string;
  private readonly consentStorePath: string;
  private readonly tombstoneStorePath: string;

  constructor(options: MedicalRecordServiceOptions = {}) {
    this.storePath = options.storePath ? path.resolve(options.storePath) : resolveDefaultStorePath();
    this.draftStorePath = options.draftStorePath ? path.resolve(options.draftStorePath) : resolveDefaultDraftStorePath();
    this.consentStorePath = options.consentStorePath ? path.resolve(options.consentStorePath) : resolveDefaultConsentStorePath();
    this.tombstoneStorePath = options.tombstoneStorePath
      ? path.resolve(options.tombstoneStorePath)
      : resolveDefaultTombstoneStorePath();
    this.records = this.loadFromDisk();
    this.drafts = this.loadDraftsFromDisk();
    this.consents = this.loadConsentsFromDisk();
    this.tombstones = this.loadTombstonesFromDisk();
  }

  listRecordsForUser(userId: string): MedicalRecordListResult {
    const list = this.records
      .filter(record => record.userId === userId && VISIBLE_STATUSES.includes(record.status))
      .sort((a, b) => getSortTime(b) - getSortTime(a))
      .map(toListItem);

    return {
      list,
      total: list.length,
    };
  }

  getRecordForUser(userId: string, recordId: string): MedicalRecordDetail | null {
    const record = this.records.find(candidate =>
      candidate.id === recordId &&
      candidate.userId === userId &&
      VISIBLE_STATUSES.includes(candidate.status)
    );

    return record ? toDetail(record) : null;
  }

  listConsultationReferenceRecordsForUser(userId: string): MedicalRecordDetail[] {
    return this.records
      .filter(record =>
        record.userId === userId &&
        REFERENCE_ELIGIBLE_STATUSES.includes(record.status) &&
        record.allowConsultationReference &&
        hasUsableRecordConsent(record)
      )
      .sort((a, b) => getSortTime(b) - getSortTime(a))
      .map(toDetail);
  }

  setConsultationReferenceForUser(
    userId: string,
    recordId: string,
    allowConsultationReference: boolean
  ): MedicalRecordDetail {
    if (!isNonEmptyString(userId) || !isNonEmptyString(recordId)) {
      throw new Error('Medical record not found');
    }

    const index = this.records.findIndex(candidate =>
      candidate.id === recordId &&
      candidate.userId === userId &&
      REFERENCE_ELIGIBLE_STATUSES.includes(candidate.status)
    );
    if (index < 0) {
      throw new Error('Medical record not found');
    }

    const record = this.records[index];
    if (allowConsultationReference && !hasUsableRecordConsent(record)) {
      throw new Error('Missing valid medical record consent');
    }

    const now = new Date().toISOString();
    const updated = normalizeStoredRecord({
      ...record,
      allowConsultationReference,
      updatedAt: now,
    });
    if (!updated) {
      throw new Error('Invalid medical record reference setting');
    }

    const previousRecords = this.records.map(cloneRecord);
    this.records[index] = updated;
    try {
      this.persistToDisk();
    } catch (error) {
      this.records = previousRecords;
      throw error;
    }

    return toDetail(updated);
  }

  updateRecordForUser(
    userId: string,
    recordId: string,
    input: UpdateMedicalRecordInput = {}
  ): MedicalRecordDetail {
    if (!isNonEmptyString(userId) || !isNonEmptyString(recordId)) {
      throw new Error('Medical record not found');
    }

    const index = this.records.findIndex(candidate =>
      candidate.id === recordId &&
      candidate.userId === userId &&
      VISIBLE_STATUSES.includes(candidate.status)
    );
    if (index < 0) {
      throw new Error('Medical record not found');
    }

    const record = this.records[index];
    const hasInput = (key: keyof UpdateMedicalRecordInput): boolean =>
      Object.prototype.hasOwnProperty.call(input, key);
    const updatedString = (
      key: keyof UpdateMedicalRecordInput,
      fallback?: string
    ): string | undefined => hasInput(key) ? optionalString(input[key]) : fallback;
    const updatedStringArray = (
      key: keyof UpdateMedicalRecordInput,
      fallback?: string[]
    ): string[] | undefined => hasInput(key) ? optionalStringArray(input[key]) : fallback;

    const title = hasInput('title') ? optionalString(input.title) : record.title;
    if (!title) {
      throw new Error('Invalid medical record update');
    }

    const type = normalizeConfirmType(input.type, record.type);
    const occurredAt = hasInput('occurredAt') ? optionalString(input.occurredAt) : record.occurredAt;
    if (!occurredAt) {
      throw new Error('Invalid medical record update');
    }

    const mainIssue = updatedString('mainIssue', record.mainIssue);
    const description = updatedString('description', record.description);
    const symptoms = updatedStringArray('symptoms', record.symptoms);
    const severity = updatedString('severity', record.severity);
    const duration = updatedString('duration', record.duration);
    const diagnosis = updatedString('diagnosis', record.diagnosis);
    const visitOrganization = updatedString('visitOrganization', record.visitOrganization);
    const department = updatedString('department', record.department);
    const doctorAdvice = updatedString('doctorAdvice', record.doctorAdvice);
    const medications = hasInput('medications')
      ? normalizeMedications(input.medications)
      : record.medications;
    const linkedReportIds = updatedStringArray('linkedReportIds', record.linkedReportIds);
    const aiSummary = updatedString('aiSummary', record.aiSummary);
    const aiTags = updatedStringArray('aiTags', record.aiTags);
    const consultationReferenceNotes = updatedString(
      'consultationReferenceNotes',
      record.consultationReferenceNotes
    );
    const allowConsultationReference = typeof input.allowConsultationReference === 'boolean'
      ? input.allowConsultationReference
      : record.allowConsultationReference;
    const sourceLabels: Partial<Record<string, MedicalRecordFieldSource>> = {
      ...(record.sourceLabels || {}),
      ...(normalizeSourceLabels(input.sourceLabels) || {}),
    };

    markEditedSource(sourceLabels, 'title', title, record.title);
    markEditedSource(sourceLabels, 'type', type, record.type);
    markEditedSource(sourceLabels, 'occurredAt', occurredAt, record.occurredAt);
    markEditedSource(sourceLabels, 'mainIssue', mainIssue, record.mainIssue);
    markEditedSource(sourceLabels, 'description', description, record.description);
    markEditedSource(sourceLabels, 'symptoms', symptoms, record.symptoms);
    markEditedSource(sourceLabels, 'severity', severity, record.severity);
    markEditedSource(sourceLabels, 'duration', duration, record.duration);
    markEditedSource(sourceLabels, 'diagnosis', diagnosis, record.diagnosis);
    markEditedSource(sourceLabels, 'visitOrganization', visitOrganization, record.visitOrganization);
    markEditedSource(sourceLabels, 'department', department, record.department);
    markEditedSource(sourceLabels, 'doctorAdvice', doctorAdvice, record.doctorAdvice, 'doctor');
    markEditedSource(sourceLabels, 'medications', medications, record.medications);
    markEditedSource(sourceLabels, 'linkedReportIds', linkedReportIds, record.linkedReportIds);
    markEditedSource(sourceLabels, 'aiSummary', aiSummary, record.aiSummary);
    markEditedSource(sourceLabels, 'aiTags', aiTags, record.aiTags);
    markEditedSource(
      sourceLabels,
      'consultationReferenceNotes',
      consultationReferenceNotes,
      record.consultationReferenceNotes
    );

    const now = new Date().toISOString();
    const updated = normalizeStoredRecord({
      ...record,
      title,
      type,
      occurredAt,
      allowConsultationReference,
      mainIssue,
      description,
      symptoms,
      severity,
      duration,
      diagnosis,
      visitOrganization,
      department,
      doctorAdvice,
      medications,
      linkedReportIds,
      aiSummary,
      aiTags,
      consultationReferenceNotes,
      sourceLabels: Object.keys(sourceLabels).length > 0 ? sourceLabels : undefined,
      updatedAt: now,
    });
    if (!updated) {
      throw new Error('Invalid medical record update');
    }

    const previousRecords = this.records.map(cloneRecord);
    this.records[index] = updated;
    try {
      this.persistToDisk();
    } catch (error) {
      this.records = previousRecords;
      throw error;
    }

    return toDetail(updated);
  }

  archiveRecordForUser(userId: string, recordId: string): MedicalRecordDetail {
    if (!isNonEmptyString(userId) || !isNonEmptyString(recordId)) {
      throw new Error('Medical record not found');
    }

    const index = this.records.findIndex(candidate =>
      candidate.id === recordId &&
      candidate.userId === userId &&
      (candidate.status === 'confirmed' || candidate.status === 'archived')
    );
    if (index < 0) {
      throw new Error('Medical record not found');
    }

    const record = this.records[index];
    if (record.status === 'archived') {
      return toDetail(record);
    }

    const now = new Date().toISOString();
    const archived = normalizeStoredRecord({
      ...record,
      status: 'archived',
      archivedAt: now,
      updatedAt: now,
    });
    if (!archived) {
      throw new Error('Invalid medical record archive');
    }

    const previousRecords = this.records.map(cloneRecord);
    this.records[index] = archived;
    try {
      this.persistToDisk();
    } catch (error) {
      this.records = previousRecords;
      throw error;
    }

    return toDetail(archived);
  }

  deleteRecordForUser(userId: string, recordId: string): void {
    if (!isNonEmptyString(userId) || !isNonEmptyString(recordId)) {
      throw new Error('Medical record not found');
    }

    const index = this.records.findIndex(candidate =>
      candidate.id === recordId &&
      candidate.userId === userId &&
      VISIBLE_STATUSES.includes(candidate.status)
    );
    if (index < 0) {
      throw new Error('Medical record not found');
    }

    const record = this.records[index];
    const deletedAt = new Date().toISOString();
    const expiresAt = new Date(
      Date.parse(deletedAt) + TOMBSTONE_RETENTION_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    const deletedRecord = normalizeStoredRecord({
      id: record.id,
      userId: record.userId,
      title: '已删除病历',
      type: record.type,
      occurredAt: deletedAt,
      status: 'deleted',
      allowConsultationReference: false,
      createdAt: record.createdAt,
      updatedAt: deletedAt,
      deletedAt,
    });
    if (!deletedRecord) {
      throw new Error('Invalid medical record delete');
    }

    const tombstone: DeletedMedicalRecordTombstone = {
      id: generateId('mrt'),
      recordId: record.id,
      userId,
      deletedAt,
      expiresAt,
      reason: 'user_deleted',
    };

    const previousRecords = this.records.map(cloneRecord);
    const previousTombstones = this.tombstones.map(cloneTombstone);
    this.records[index] = deletedRecord;
    this.tombstones = [
      ...this.tombstones.filter(item => item.recordId !== record.id),
      tombstone,
    ];

    try {
      this.persistToDisk();
      this.persistTombstonesToDisk();
    } catch (error) {
      this.records = previousRecords;
      this.tombstones = previousTombstones;
      throw error;
    }
  }

  upsertRecord(record: HealthEventRecord): HealthEventRecord {
    const normalized = normalizeStoredRecord(record);
    if (!normalized) {
      throw new Error('Invalid medical record');
    }

    const previousRecords = this.records.map(cloneRecord);
    const index = this.records.findIndex(candidate => candidate.id === normalized.id);
    if (index >= 0) {
      this.records[index] = normalized;
    } else {
      this.records.push(normalized);
    }

    try {
      this.persistToDisk();
    } catch (error) {
      this.records = previousRecords;
      throw error;
    }

    return cloneRecord(normalized);
  }

  createConsentForUser(userId: string, input: CreateMedicalRecordConsentInput): MedicalRecordConsentDetail {
    if (!isNonEmptyString(userId) || !isNonEmptyString(input.purpose)) {
      throw new Error('Invalid medical record consent');
    }

    const now = new Date().toISOString();
    const consent: MedicalRecordConsentRecord = {
      id: generateId('mrc'),
      userId,
      purpose: input.purpose,
      scope: optionalStringArray(input.scope) ?? [],
      grantedAt: now,
      noticeVersion: optionalString(input.noticeVersion),
      expiresAt: optionalString(input.expiresAt),
    };

    const previousConsents = this.consents.map(cloneConsent);
    this.consents.push(consent);
    try {
      this.persistConsentsToDisk();
    } catch (error) {
      this.consents = previousConsents;
      throw error;
    }

    return toConsentDetail(consent);
  }

  async createDraftForUser(userId: string, input: CreateMedicalRecordDraftInput): Promise<MedicalRecordDraftDetail> {
    if (!isNonEmptyString(userId) || !isNonEmptyString(input.consentId) || !VALID_DRAFT_SOURCE_TYPES.has(input.sourceType)) {
      throw new Error('Invalid medical record draft');
    }

    const consent = this.findUsableDraftConsent(userId, input.consentId);
    if (!consent) {
      throw new Error('Missing valid medical record consent');
    }

    const report = input.sourceType === 'report'
      ? await reportService.getReport(input.reportId || '')
      : null;
    if (input.sourceType === 'report' && (!report || report.userId !== userId)) {
      throw new Error('Report not found');
    }

    const suggestion = medicalRecordAiService.buildDraftSuggestion(input, report);
    const now = new Date().toISOString();
    const draft: MedicalRecordDraft = {
      id: generateId('mrd'),
      userId,
      sourceType: input.sourceType,
      status: 'draft',
      title: suggestion.title,
      type: suggestion.type,
      occurredAt: suggestion.occurredAt,
      mainIssue: suggestion.mainIssue,
      description: suggestion.description,
      symptoms: suggestion.symptoms,
      diagnosis: suggestion.diagnosis,
      medications: suggestion.medications,
      linkedReportIds: suggestion.linkedReportIds,
      aiSummary: suggestion.aiSummary,
      aiTags: suggestion.aiTags,
      consultationReferenceNotes: suggestion.consultationReferenceNotes,
      fieldsNeedingConfirmation: suggestion.fieldsNeedingConfirmation,
      sourceLabels: suggestion.sourceLabels,
      consent: {
        id: consent.id,
        purpose: consent.purpose,
        scope: consent.scope,
        grantedAt: consent.grantedAt,
        noticeVersion: consent.noticeVersion,
      },
      createdAt: now,
      updatedAt: now,
    };

    const normalized = normalizeDraft(draft);
    if (!normalized) {
      throw new Error('Invalid medical record draft');
    }

    const previousDrafts = this.drafts.map(cloneDraft);
    this.drafts.push(normalized);
    try {
      this.persistDraftsToDisk();
    } catch (error) {
      this.drafts = previousDrafts;
      throw error;
    }

    return toDraftDetail(normalized);
  }

  getDraftForUser(userId: string, draftId: string): MedicalRecordDraftDetail | null {
    const draft = this.drafts.find(candidate =>
      candidate.id === draftId &&
      candidate.userId === userId &&
      candidate.status === 'draft'
    );

    return draft ? toDraftDetail(draft) : null;
  }

  confirmDraftForUser(
    userId: string,
    draftId: string,
    input: ConfirmMedicalRecordDraftInput
  ): MedicalRecordDetail {
    if (!isNonEmptyString(userId) || !isNonEmptyString(draftId)) {
      throw new Error('Medical record draft not found');
    }

    const draftIndex = this.drafts.findIndex(candidate =>
      candidate.id === draftId &&
      candidate.userId === userId &&
      candidate.status === 'draft'
    );
    if (draftIndex < 0) {
      throw new Error('Medical record draft not found');
    }

    const draft = this.drafts[draftIndex];
    const hasInput = (key: keyof ConfirmMedicalRecordDraftInput): boolean =>
      Object.prototype.hasOwnProperty.call(input, key);
    const confirmedString = (
      key: keyof ConfirmMedicalRecordDraftInput,
      fallback?: string
    ): string | undefined => hasInput(key) ? optionalString(input[key]) : fallback;
    const confirmedStringArray = (
      key: keyof ConfirmMedicalRecordDraftInput,
      fallback?: string[]
    ): string[] | undefined => hasInput(key) ? optionalStringArray(input[key]) : fallback;
    const confirmedMedications = hasInput('medications')
      ? normalizeMedications(input.medications)
      : draft.medications;

    const title = optionalString(input.title) || draft.title;
    const type = normalizeConfirmType(input.type, draft.type);
    const occurredAt = optionalString(input.occurredAt) || draft.occurredAt;
    const mainIssue = confirmedString('mainIssue', draft.mainIssue);
    const description = confirmedString('description', draft.description);
    const symptoms = confirmedStringArray('symptoms', draft.symptoms);
    const severity = confirmedString('severity');
    const duration = confirmedString('duration');
    const diagnosis = confirmedString('diagnosis', draft.diagnosis);
    const visitOrganization = confirmedString('visitOrganization');
    const department = confirmedString('department');
    const doctorAdvice = confirmedString('doctorAdvice');
    const linkedReportIds = confirmedStringArray('linkedReportIds', draft.linkedReportIds);
    const aiSummary = confirmedString('aiSummary', draft.aiSummary);
    const aiTags = confirmedStringArray('aiTags', draft.aiTags);
    const consultationReferenceNotes = confirmedString('consultationReferenceNotes', draft.consultationReferenceNotes);
    const medications = confirmedMedications;
    const allowConsultationReference = typeof input.allowConsultationReference === 'boolean'
      ? input.allowConsultationReference
      : true;
    const sourceLabels: Partial<Record<string, MedicalRecordFieldSource>> = {
      ...(draft.sourceLabels || {}),
    };

    markEditedSource(sourceLabels, 'title', title, draft.title);
    markEditedSource(sourceLabels, 'type', type, draft.type);
    markEditedSource(sourceLabels, 'occurredAt', occurredAt, draft.occurredAt);
    markEditedSource(sourceLabels, 'mainIssue', mainIssue, draft.mainIssue);
    markEditedSource(sourceLabels, 'description', description, draft.description);
    markEditedSource(sourceLabels, 'symptoms', symptoms, draft.symptoms);
    markEditedSource(sourceLabels, 'severity', severity, undefined);
    markEditedSource(sourceLabels, 'duration', duration, undefined);
    markEditedSource(sourceLabels, 'diagnosis', diagnosis, draft.diagnosis);
    markEditedSource(sourceLabels, 'visitOrganization', visitOrganization, undefined);
    markEditedSource(sourceLabels, 'department', department, undefined);
    markEditedSource(sourceLabels, 'doctorAdvice', doctorAdvice, undefined, 'doctor');
    markEditedSource(sourceLabels, 'medications', medications, draft.medications);
    markEditedSource(sourceLabels, 'linkedReportIds', linkedReportIds, draft.linkedReportIds);
    markEditedSource(sourceLabels, 'aiSummary', aiSummary, draft.aiSummary);
    markEditedSource(sourceLabels, 'aiTags', aiTags, draft.aiTags);
    markEditedSource(sourceLabels, 'consultationReferenceNotes', consultationReferenceNotes, draft.consultationReferenceNotes);

    const now = new Date().toISOString();
    const record: HealthEventRecord = {
      id: generateId('mr'),
      userId,
      title,
      type,
      occurredAt,
      status: 'confirmed',
      allowConsultationReference,
      mainIssue,
      description,
      symptoms,
      severity,
      duration,
      diagnosis,
      visitOrganization,
      department,
      doctorAdvice,
      medications,
      linkedReportIds,
      aiSummary,
      aiTags,
      consultationReferenceNotes,
      sourceLabels: Object.keys(sourceLabels).length > 0 ? sourceLabels : undefined,
      consent: {
        purpose: draft.consent.purpose,
        scope: draft.consent.scope,
        grantedAt: draft.consent.grantedAt,
      },
      createdAt: now,
      updatedAt: now,
      confirmedAt: now,
    };

    const normalized = normalizeStoredRecord(record);
    if (!normalized) {
      throw new Error('Invalid medical record confirmation');
    }

    const previousRecords = this.records.map(cloneRecord);
    const previousDrafts = this.drafts.map(cloneDraft);
    this.records.push(normalized);
    this.drafts.splice(draftIndex, 1);

    try {
      this.persistToDisk();
      this.persistDraftsToDisk();
    } catch (error) {
      this.records = previousRecords;
      this.drafts = previousDrafts;
      throw error;
    }

    return toDetail(normalized);
  }

  seedForTest(records: MedicalRecordListRecord[]): void {
    this.records = records
      .map(record => normalizeStoredRecord(record))
      .filter((record): record is HealthEventRecord => Boolean(record));
  }

  clearForTest(): void {
    this.records = [];
    this.drafts = [];
    this.consents = [];
    this.tombstones = [];
  }

  getStorePathForTest(): string {
    return this.storePath;
  }

  getTombstoneStorePathForTest(): string {
    return this.tombstoneStorePath;
  }

  getTombstonesForTest(): DeletedMedicalRecordTombstone[] {
    return this.tombstones.map(cloneTombstone);
  }

  private findUsableDraftConsent(userId: string, consentId: string): MedicalRecordConsentRecord | null {
    const consent = this.consents.find(candidate =>
      candidate.id === consentId &&
      candidate.userId === userId &&
      candidate.purpose === DRAFT_CONSENT_PURPOSE &&
      !candidate.revokedAt
    );
    if (!consent) {
      return null;
    }

    if (consent.expiresAt && Date.parse(consent.expiresAt) <= Date.now()) {
      return null;
    }

    return consent;
  }

  private loadFromDisk(): HealthEventRecord[] {
    try {
      if (!fs.existsSync(this.storePath)) {
        return [];
      }

      const raw = fs.readFileSync(this.storePath, 'utf8');
      if (!raw.trim()) {
        return [];
      }

      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed
        .map(item => normalizeStoredRecord(item))
        .filter((record): record is HealthEventRecord => Boolean(record));
    } catch (error) {
      console.warn('[medical-record] 加载病历存储失败，将使用空病历库：', error);
      return [];
    }
  }

  private loadDraftsFromDisk(): MedicalRecordDraft[] {
    return this.loadArrayFromDisk(this.draftStorePath, normalizeDraft, '加载病历草稿存储失败，将使用空草稿库');
  }

  private loadConsentsFromDisk(): MedicalRecordConsentRecord[] {
    return this.loadArrayFromDisk(this.consentStorePath, normalizeConsentRecord, '加载病历授权存储失败，将使用空授权库');
  }

  private loadTombstonesFromDisk(): DeletedMedicalRecordTombstone[] {
    return this.loadArrayFromDisk(
      this.tombstoneStorePath,
      normalizeTombstone,
      '加载病历删除审计存储失败，将使用空审计库'
    );
  }

  private loadArrayFromDisk<T>(
    filePath: string,
    normalize: (value: unknown) => T | null,
    errorMessage: string
  ): T[] {
    try {
      if (!fs.existsSync(filePath)) {
        return [];
      }

      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) {
        return [];
      }

      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed
        .map(item => normalize(item))
        .filter((item): item is T => Boolean(item));
    } catch (error) {
      console.warn(`[medical-record] ${errorMessage}：`, error);
      return [];
    }
  }

  private persistToDisk(): void {
    this.persistJsonArray(this.storePath, this.records, '保存病历存储失败');
  }

  private persistDraftsToDisk(): void {
    this.persistJsonArray(this.draftStorePath, this.drafts, '保存病历草稿存储失败');
  }

  private persistConsentsToDisk(): void {
    this.persistJsonArray(this.consentStorePath, this.consents, '保存病历授权存储失败');
  }

  private persistTombstonesToDisk(): void {
    this.persistJsonArray(this.tombstoneStorePath, this.tombstones, '保存病历删除审计存储失败');
  }

  private persistJsonArray(filePath: string, value: unknown[], errorMessage: string): void {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const tempPath = `${filePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(value, null, 2), 'utf8');
      fs.renameSync(tempPath, filePath);
    } catch (error) {
      console.warn(`[medical-record] ${errorMessage}：`, error);
      throw error;
    }
  }
}

export const medicalRecordService = new MedicalRecordService();
