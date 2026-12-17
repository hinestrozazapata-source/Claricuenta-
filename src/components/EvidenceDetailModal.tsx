import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
  X,
  Loader2,
  Download,
} from 'lucide-react';
import {
  type AuditProfile,
  DOC_TYPE_LABELS,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseScope,
  FIELD_LIMITS,
  formatCurrency,
  getReimbursableAmount,
  REIMBURSEMENT_LABELS,
  type ReimbursementStatus,
  SCOPE_LABELS,
} from '../types/audit';
import { getEvidenceFromVault, type StoredEvidence } from '../lib/evidenceStore';

interface EvidenceDetailModalProps {
  expense: ExpenseRecord | null;
  profile: AuditProfile;
  onClose: () => void;
  onUpdateExpense: (
    expenseId: string,
    previousStatus: ExpenseRecord['reimbursementStatus'],
    updated: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

export const EvidenceDetailModal: React.FC<EvidenceDetailModalProps> = ({
  expense,
  profile,
  onClose,
  onUpdateExpense,
}) => {
  const [vaultItem, setVaultItem] = useState<StoredEvidence | null>(null);
  const [loadingVault, setLoadingVault] = useState(false);

  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Otros');
  const [scope, setScope] = useState<ExpenseScope>('cuota_ordinaria');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [splitPercent, setSplitPercent] = useState('0');
  const [reimbursementStatus, setReimbursementStatus] =
    useState<ReimbursementStatus>('no_aplica');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!expense) return;
    setMerchant(expense.merchant);
    setDate(expense.date);
    setAmount(String(expense.amount));
    setCategory(expense.category);
    setScope(expense.scope);
    setInvoiceNumber(expense.invoiceNumber);
    setSplitPercent(String(expense.splitPercent));
    setReimbursementStatus(expense.reimbursementStatus);
    setDescription(expense.description);
    setNotes(expense.notes);
    setFeedback(null);

    if (expense.evidenceId) {
      setLoadingVault(true);
      getEvidenceFromVault(expense.evidenceId)
        .then((item) => setVaultItem(item))
        .finally(() => setLoadingVault(false));
    } else {
      setVaultItem(null);
      setLoadingVault(false);
    }
  }, [expense]);

  if (!expense) return null;

  const isLocked = expense.reimbursementStatus === 'reembolsado';
  const reimbursable = getReimbursableAmount({
    ...expense,
    amount: Number(amount) || expense.amount,
    scope,
    splitPercent: Number(splitPercent) || 0,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdateExpense(expense.id, expense.reimbursementStatus, {
        date: isLocked ? expense.date : date,
        merchant: isLocked ? expense.merchant : merchant.trim() || expense.merchant,
        description: isLocked ? expense.description : description.trim(),
        amount: isLocked ? expense.amount : Math.max(1, Number(amount) || expense.amount),
        category: isLocked ? expense.category : category,
        scope: isLocked ? expense.scope : scope,
        documentType: expense.documentType,
        invoiceNumber: isLocked ? expense.invoiceNumber : invoiceNumber.trim(),
        hasEvidence: expense.hasEvidence,
        evidenceId: expense.evidenceId,
        evidenceName: expense.evidenceName,
        evidenceHash: expense.evidenceHash,
        splitPercent: isLocked
          ? expense.splitPercent
          : scope === 'extraordinario_compartido'
            ? Math.min(100, Math.max(0, Number(splitPercent) || 0))
            : 0,
        reimbursementStatus: isLocked
          ? 'reembolsado'
          : scope === 'extraordinario_compartido'
            ? reimbursementStatus
            : 'no_aplica',
        notes: notes.trim(),
        aiClassified: expense.aiClassified,
      });
      setFeedback('Cambios guardados en el movimiento.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'No se pudo actualizar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-modal-title"
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="evidence-modal-title" className="text-lg font-bold text-slate-900">
              Detalle de movimiento y evidencia documental
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {expense.date} · {DOC_TYPE_LABELS[expense.documentType]}
              {expense.invoiceNumber ? ` · Ref. ${expense.invoiceNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Evidence Visual / Hash */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              {loadingVault ? (
                <div className="py-12 flex flex-col items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
                  <span>Cargando soporte de la bóveda...</span>
                </div>
              ) : vaultItem ? (
                vaultItem.mimeType === 'application/pdf' ? (
                  <div className="py-8 text-center space-y-3">
                    <FileText className="w-10 h-10 text-emerald-700 mx-auto" />
                    <p className="text-sm font-medium text-slate-900 break-all">
                      {vaultItem.fileName}
                    </p>
                    <a
                      href={vaultItem.dataUrl}
                      download={vaultItem.fileName}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar PDF original</span>
                    </a>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <img
                      src={vaultItem.dataUrl}
                      alt={`Factura ${expense.merchant}`}
                      className="w-full max-h-80 object-contain rounded-lg border border-slate-200 bg-white"
                    />
                    <a
                      href={vaultItem.dataUrl}
                      download={vaultItem.fileName || `evidencia_${expense.date}.jpg`}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar imagen original</span>
                    </a>
                  </div>
                )
              ) : (
                <div className="py-8 text-center space-y-2">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-medium text-slate-700">
                    {expense.hasEvidence
                      ? expense.evidenceName || 'Soporte registrado'
                      : 'Movimiento registrado sin archivo adjunto'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {expense.hasEvidence
                      ? 'Los metadatos y la huella criptográfica están sincronizados en este registro.'
                      : 'Escanea una factura nueva para adjuntar evidencia fotográfica o PDF.'}
                  </p>
                </div>
              )}
            </div>

            {expense.evidenceHash && (
              <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Huella de integridad SHA-256</span>
                </div>
                <p className="font-mono-num text-[11px] text-slate-500 break-all">
                  {expense.evidenceHash}
                </p>
              </div>
            )}

            {isLocked && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <span>
                  Este gasto ya fue marcado como <strong>Reembolsado</strong>. Por integridad de auditoría los montos y alcances quedan bloqueados; solo puedes actualizar las notas.
                </span>
              </div>
            )}
          </div>

          {/* Right: Editable Audit Form */}
          <form onSubmit={handleSave} className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Comercio</label>
                <input
                  type="text"
                  disabled={isLocked}
                  maxLength={FIELD_LIMITS.merchant}
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Monto ({profile.currency})
                </label>
                <input
                  type="number"
                  disabled={isLocked}
                  min="1"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fecha</label>
                <input
                  type="date"
                  disabled={isLocked}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Categoría</label>
                <select
                  disabled={isLocked}
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alcance</label>
                <select
                  disabled={isLocked}
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ExpenseScope)}
                  className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                >
                  {(Object.keys(SCOPE_LABELS) as ExpenseScope[]).map((s) => (
                    <option key={s} value={s}>
                      {SCOPE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nº Factura / Referencia
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  maxLength={FIELD_LIMITS.invoiceNumber}
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>

              {scope === 'extraordinario_compartido' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      % Reembolsable ({formatCurrency(reimbursable, profile.currency)})
                    </label>
                    <input
                      type="number"
                      disabled={isLocked}
                      min="0"
                      max="100"
                      value={splitPercent}
                      onChange={(e) => setSplitPercent(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono-num bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Estado de reembolso
                    </label>
                    <select
                      disabled={isLocked}
                      value={reimbursementStatus}
                      onChange={(e) =>
                        setReimbursementStatus(e.target.value as ReimbursementStatus)
                      }
                      className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg"
                    >
                      <option value="pendiente">{REIMBURSEMENT_LABELS.pendiente}</option>
                      <option value="reembolsado">{REIMBURSEMENT_LABELS.reembolsado}</option>
                    </select>
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Descripción</label>
                <textarea
                  rows={2}
                  disabled={isLocked}
                  maxLength={FIELD_LIMITS.description}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-100 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notas de auditoría
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>

            {feedback && (
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Guardar cambios del registro</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
