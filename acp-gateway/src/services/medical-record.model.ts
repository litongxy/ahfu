export type MedicalRecordType = 'symptom' | 'visit' | 'medication' | 'report' | 'ai_summary';

export type MedicalRecordStatus = 'draft' | 'confirmed' | 'archived' | 'deleted';

export type MedicalRecordFieldSource = 'user' | 'doctor' | 'report' | 'ai';

export interface MedicalRecordMedication {
  name: string;
  dose?: string;
  frequency?: string;
  startedAt?: string;
  endedAt?: string;
  effectOrReaction?: string;
}

export interface MedicalRecordConsentEvidence {
  purpose: string;
  scope: string[];
  grantedAt: string;
}

export interface MedicalRecordConsentRecord extends MedicalRecordConsentEvidence {
  id: string;
  userId: string;
  noticeVersion?: string;
  expiresAt?: string;
  revokedAt?: string;
}

export interface HealthEventRecord {
  id: string;
  userId: string;
  title: string;
  type: MedicalRecordType;
  occurredAt: string;
  status: MedicalRecordStatus;
  allowConsultationReference: boolean;
  mainIssue?: string;
  description?: string;
  symptoms?: string[];
  severity?: string;
  duration?: string;
  diagnosis?: string;
  visitOrganization?: string;
  department?: string;
  doctorAdvice?: string;
  medications?: MedicalRecordMedication[];
  linkedReportIds?: string[];
  aiSummary?: string;
  aiTags?: string[];
  consultationReferenceNotes?: string;
  fieldsNeedingConfirmation?: string[];
  sourceLabels?: Partial<Record<string, MedicalRecordFieldSource>>;
  consent?: MedicalRecordConsentEvidence;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string;
  archivedAt?: string;
  deletedAt?: string;
}

export type MedicalRecordListRecord = HealthEventRecord;

export interface MedicalRecordDraft {
  id: string;
  userId: string;
  sourceType: 'upload' | 'report' | 'text' | 'manual';
  status: 'draft';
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
  consent: MedicalRecordConsentEvidence & {
    id: string;
    noticeVersion?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export type MedicalRecordConsentDetail = Omit<MedicalRecordConsentRecord, 'userId'>;

export type MedicalRecordDraftDetail = Omit<MedicalRecordDraft, 'userId'>;

export interface CreateMedicalRecordConsentInput {
  purpose: string;
  scope?: string[];
  noticeVersion?: string;
  expiresAt?: string;
}

export interface CreateMedicalRecordDraftInput {
  consentId: string;
  sourceType: MedicalRecordDraft['sourceType'];
  text?: string;
  reportId?: string;
  manualFields?: {
    title?: string;
    type?: string;
    occurredAt?: string;
    mainIssue?: string;
    description?: string;
    symptoms?: string[];
    diagnosis?: string;
    medications?: MedicalRecordMedication[];
    aiSummary?: string;
    aiTags?: string[];
    consultationReferenceNotes?: string;
  };
}

export interface ConfirmMedicalRecordDraftInput {
  title?: string;
  type?: string;
  occurredAt?: string;
  allowConsultationReference?: boolean;
  mainIssue?: string;
  description?: string;
  symptoms?: string[];
  severity?: string;
  duration?: string;
  diagnosis?: string;
  visitOrganization?: string;
  department?: string;
  doctorAdvice?: string;
  medications?: MedicalRecordMedication[];
  linkedReportIds?: string[];
  aiSummary?: string;
  aiTags?: string[];
  consultationReferenceNotes?: string;
  sourceLabels?: Partial<Record<string, MedicalRecordFieldSource>>;
}

export interface UpdateMedicalRecordInput {
  title?: string;
  type?: string;
  occurredAt?: string;
  allowConsultationReference?: boolean;
  mainIssue?: string;
  description?: string;
  symptoms?: string[];
  severity?: string;
  duration?: string;
  diagnosis?: string;
  visitOrganization?: string;
  department?: string;
  doctorAdvice?: string;
  medications?: MedicalRecordMedication[];
  linkedReportIds?: string[];
  aiSummary?: string;
  aiTags?: string[];
  consultationReferenceNotes?: string;
  sourceLabels?: Partial<Record<string, MedicalRecordFieldSource>>;
}

export interface MedicalRecordAuthorization {
  id: string;
  userId: string;
  granteeId?: string;
  granteeRole: 'doctor' | 'health_advisor' | 'customer_service';
  scope: string[];
  grantedAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface MedicalRecordAccessLog {
  id: string;
  userId: string;
  authorizationId: string;
  accessorId: string;
  accessorRole: MedicalRecordAuthorization['granteeRole'];
  scope: string[];
  accessedAt: string;
  scene?: string;
}

export interface DeletedMedicalRecordTombstone {
  id: string;
  recordId: string;
  userId: string;
  deletedAt: string;
  expiresAt: string;
  reason?: string;
}

export interface MedicalRecordListItem {
  id: string;
  title: string;
  type: MedicalRecordType;
  occurredAt: string;
  status: MedicalRecordStatus;
  allowConsultationReference: boolean;
}

export type MedicalRecordDetail = Omit<HealthEventRecord, 'userId' | 'deletedAt'>;

export interface MedicalRecordListResult {
  list: MedicalRecordListItem[];
  total: number;
}
