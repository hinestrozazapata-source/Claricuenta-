export type AuditMode = 'cuota_alimentaria' | 'personal' | 'mixto';

export type CurrencyCode = 'COP' | 'USD' | 'MXN' | 'EUR';

export const EXPENSE_CATEGORIES = [
  'Alimentación',
  'Educación',
  'Salud y EPS',
  'Vestuario',
  'Vivienda y Servicios',
  'Transporte',
  'Recreación',
  'Deudas y Compromisos',
  'Otros',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type ExpenseScope = 'cuota_ordinaria' | 'extraordinario_compartido' | 'personal';

export type DocumentType =
  | 'factura_electronica'
  | 'recibo_fisico'
  | 'comprobante_transferencia'
  | 'foto_evidencia'
  | 'sin_soporte';

export type ReimbursementStatus = 'no_aplica' | 'pendiente' | 'reembolsado';

export interface AuditProfile {
  ownerId: string;
  holderName: string;
  auditMode: AuditMode;
  beneficiaryName: string;
  coParentName: string;
  monthlyQuota: number;
  sharedSplitPercent: number;
  currency: CurrencyCode;
  demoSeeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  merchant: string;
  description: string;
  amount: number;
  category: ExpenseCategory;
  scope: ExpenseScope;
  documentType: DocumentType;
  invoiceNumber: string;
  hasEvidence: boolean;
  evidenceId: string;
  evidenceName: string;
  evidenceHash: string;
  splitPercent: number;
  reimbursementStatus: ReimbursementStatus;
  notes: string;
  aiClassified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScannedReceiptResult {
  merchant: string;
  date: string;
  amount: number;
  category: ExpenseCategory;
  scope: ExpenseScope;
  documentType: Exclude<DocumentType, 'sin_soporte'>;
  invoiceNumber: string;
  description: string;
  confidence: 'Alta' | 'Media' | 'Baja';
  auditReason: string;
}

export interface QrSpecificationItem {
  label: string;
  value: string;
}

export interface ParsedQrInvoiceResult {
  merchant: string;
  date: string;
  time: string;
  invoiceNumber: string;
  issuerTaxId: string;
  buyerId: string;
  subtotal: number;
  taxIva: number;
  otherTaxes: number;
  amount: number;
  cufe: string;
  verificationUrl: string;
  category: ExpenseCategory;
  scope: ExpenseScope;
  description: string;
  auditReason: string;
  specifications: QrSpecificationItem[];
  rawQr: string;
}

export type ActiveSection =
  | 'panel'
  | 'escanear'
  | 'movimientos'
  | 'reportes'
  | 'guia'
  | 'ayuda';

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  'Alimentación': '#047857',
  'Educación': '#0369A1',
  'Salud y EPS': '#B91C1C',
  'Vestuario': '#7C3AED',
  'Vivienda y Servicios': '#B45309',
  'Transporte': '#0F766E',
  'Recreación': '#4338CA',
  'Deudas y Compromisos': '#475569',
  'Otros': '#64748B',
};

export const SCOPE_LABELS: Record<ExpenseScope, string> = {
  cuota_ordinaria: 'Cuota ordinaria',
  extraordinario_compartido: 'Extraordinario compartido',
  personal: 'Gasto personal',
};

export const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  factura_electronica: 'Factura electrónica',
  recibo_fisico: 'Recibo físico',
  comprobante_transferencia: 'Comprobante transferencia',
  foto_evidencia: 'Foto de evidencia',
  sin_soporte: 'Sin soporte',
};

export const REIMBURSEMENT_LABELS: Record<ReimbursementStatus, string> = {
  no_aplica: 'No aplica',
  pendiente: 'Pendiente de reembolso',
  reembolsado: 'Reembolsado',
};

export const AUDIT_MODE_LABELS: Record<AuditMode, string> = {
  cuota_alimentaria: 'Cuota alimentaria e hijos',
  personal: 'Finanzas personales / hogar',
  mixto: 'Mixto (cuota + personal)',
};

export const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const MONTH_SHORT_NAMES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

export function formatCurrency(amount: number, currency: CurrencyCode = 'COP'): string {
  const localeMap: Record<CurrencyCode, string> = {
    COP: 'es-CO',
    USD: 'en-US',
    MXN: 'es-MX',
    EUR: 'es-ES',
  };
  const maximumFractionDigits = currency === 'COP' ? 0 : 2;
  return new Intl.NumberFormat(localeMap[currency], {
    style: 'currency',
    currency,
    maximumFractionDigits,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function getReimbursableAmount(expense: ExpenseRecord): number {
  if (expense.scope !== 'extraordinario_compartido' || expense.splitPercent <= 0) {
    return 0;
  }
  return Math.round((expense.amount * expense.splitPercent) / 100);
}

// Validation limits verbatim from firebase-blueprint.json
export const FIELD_LIMITS = {
  holderName: 120,
  beneficiaryName: 120,
  coParentName: 120,
  merchant: 140,
  description: 500,
  invoiceNumber: 80,
  evidenceId: 128,
  evidenceName: 160,
  evidenceHash: 64,
  notes: 600,
  maxAmount: 10000000000,
} as const;

export function createDefaultProfile(ownerId = 'local-user'): AuditProfile {
  return {
    ownerId,
    holderName: '',
    auditMode: 'cuota_alimentaria',
    beneficiaryName: '',
    coParentName: '',
    monthlyQuota: 1200000,
    sharedSplitPercent: 50,
    currency: 'COP',
    demoSeeded: false,
  };
}
