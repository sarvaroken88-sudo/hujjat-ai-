export type UserRole = 'user' | 'admin';
export type PlanCode = 'free' | 'pro' | 'business';
export type RiskLevel = 'low' | 'medium' | 'high';
export type DocumentCategory =
  | 'Shartnoma'
  | 'Bank / Kredit'
  | 'Soliq'
  | 'Mehnat / Ish'
  | 'Ijara'
  | 'Savdo / Xizmat'
  | 'Boshqa';

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  companyName: string | null;
  role: UserRole;
  planCode: PlanCode;
  emailVerified: boolean;
  emailVerifyTokenHash: string | null;
  passwordResetTokenHash: string | null;
  passwordResetExpiresAt: string | null;
  isBlocked: boolean;
  preferredDepth: 'standard' | 'detailed';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  companyName: string | null;
  role: UserRole;
  planCode: PlanCode;
  planName: string;
  monthlyLimit: number;
  maxFileSizeMb: number;
  chatEnabled: boolean;
  usedThisMonth: number;
  emailVerified: boolean;
  isBlocked: boolean;
  preferredDepth: 'standard' | 'detailed';
  createdAt: string;
  lastLoginAt: string | null;
}

export interface RefreshSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent: string;
  expiresAt: string;
  createdAt: string;
}

export interface PlanRecord {
  id: PlanCode;
  name: string;
  audience: string;
  priceMonthlyUzs: number;
  monthlyLimit: number;
  maxFileSizeMb: number;
  chatEnabled: boolean;
  prioritySupport: boolean;
  features: string[];
  highlighted: boolean;
}

export interface RiskClause {
  title: string;
  severity: RiskLevel;
  pageRef: string;
  quote: string;
  explanation: string;
  suggestion: string;
}

export interface KeyObligation {
  party: string;
  obligation: string;
  deadline: string;
}

export interface FinancialTerm {
  label: string;
  value: string;
  note: string;
}

export interface GlossaryItem {
  term: string;
  meaning: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface DocumentAnalysisRecord {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  category: DocumentCategory;
  title: string;
  summary: string;
  plainLanguageExplanation: string;
  riskLevel: RiskLevel;
  riskReason: string;
  riskyClauses: RiskClause[];
  obligations: KeyObligation[];
  financialTerms: FinancialTerm[];
  deadlines: string[];
  recommendations: string[];
  glossary: GlossaryItem[];
  sourceTextExcerpt: string;
  isSaved: boolean;
  chatMessages: ChatMessage[];
  modelUsed: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  planCode: PlanCode;
  amountUzs: number;
  method: string;
  status: 'pending' | 'approved' | 'rejected';
  referenceCode: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAt: string;
}

export type AiProviderType = 'gemini' | 'openai_compatible';

export interface AiProviderConfig {
  provider: AiProviderType;
  providerLabel: string;
  model: string;
  baseUrl: string;
  apiKeyEnvVar: string;
  thinkingLevel: 'minimal' | 'low' | 'medium';
}

export interface MarketSizeConfig {
  tamUsdMillions: number;
  samUsdMillions: number;
  somUsdMillions: number;
  targetUsersCount: number;
  avgArpuUzs: number;
  annualGrowthPct: number;
  note: string;
}

export interface PlatformSettings {
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  cardNumber: string;
  cardHolder: string;
  bankDetails: string;
  maintenanceMode: boolean;
  allowRegistrations: boolean;
  zeroRetentionNotice: string;
  adminUsername: string;
  adminPasswordHash: string | null;
  snowEnabled: boolean;
  telegramBotUsername: string;
  aiConfig: AiProviderConfig;
  marketConfig: MarketSizeConfig;
}

export interface DbSchema {
  users: UserRecord[];
  sessions: RefreshSessionRecord[];
  plans: PlanRecord[];
  documents: DocumentAnalysisRecord[];
  payments: PaymentRecord[];
  auditLogs: AuditLogRecord[];
  settings: PlatformSettings;
}
