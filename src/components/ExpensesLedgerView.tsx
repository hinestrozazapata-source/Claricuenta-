import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  FileWarning,
  RotateCcw,
  ScanLine,
  Search,
  Trash2,
} from 'lucide-react';
import { PeriodPickerButton } from './PeriodPickerButton';
import {
  type AuditProfile,
  DOC_TYPE_LABELS,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseScope,
  formatCurrency,
  getReimbursableAmount,
  REIMBURSEMENT_LABELS,
  SCOPE_LABELS,
} from '../types/audit';

interface ExpensesLedgerViewProps {
  profile: AuditProfile;
  expenses: ExpenseRecord[];
  selectedYear: number | 'all';
  availableYears: number[];
  initialMonthFilter: number | 'all';
  initialCategoryFilter: ExpenseCategory | 'all';
  onYearChange: (year: number | 'all') => void;
  onClearPresetFilters: () => void;
  onInspectExpense: (expense: ExpenseRecord) => void;
  onDeleteExpense: (expense: ExpenseRecord) => Promise<void>;
  onMarkReimbursed: (expense: ExpenseRecord) => Promise<void>;
  onGoScan: () => void;
}

export const ExpensesLedgerView: React.FC<ExpensesLedgerViewProps> = ({
  profile,
  expenses,
  selectedYear,
  availableYears,
  initialMonthFilter,
  initialCategoryFilter,
  onYearChange,
  onClearPresetFilters,
  onInspectExpense,
  onDeleteExpense,
  onMarkReimbursed,
  onGoScan,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [monthFilter, setMonthFilter] = useState<number | 'all'>(initialMonthFilter);
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>(
    initialCategoryFilter
  );
  const [scopeFilter, setScopeFilter] = useState<ExpenseScope | 'all'>('all');
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | 'con_soporte' | 'sin_soporte'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setMonthFilter(initialMonthFilter);
  }, [initialMonthFilter]);

  React.useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (selectedYear !== 'all' && !e.date.startsWith(`${selectedYear}-`)) return false;
        if (monthFilter !== 'all') {
          const mm = String(monthFilter + 1).padStart(2, '0');
          if (e.date.slice(5, 7) !== mm) return false;
        }
        if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
        if (scopeFilter !== 'all' && e.scope !== scopeFilter) return false;
        if (evidenceFilter === 'con_soporte' && !e.hasEvidence) return false;
        if (evidenceFilter === 'sin_soporte' && e.hasEvidence) return false;
        if (q) {
          const hay = `${e.merchant} ${e.description} ${e.invoiceNumber} ${e.category} ${e.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, selectedYear, monthFilter, categoryFilter, scopeFilter, evidenceFilter, searchTerm]);

  const filteredTotal = useMemo(
    () => filtered.reduce((acc, item) => acc + item.amount, 0),
    [filtered]
  );

  const hasActiveFilters =
    selectedYear !== 'all' ||
    monthFilter !== 'all' ||
    categoryFilter !== 'all' ||
    scopeFilter !== 'all' ||
    evidenceFilter !== 'all' ||
    searchTerm.trim() !== '';

  const resetFilters = () => {
    setSearchTerm('');
    onYearChange('all');
    setMonthFilter('all');
    setCategoryFilter('all');
    setScopeFilter('all');
    setEvidenceFilter('all');
    onClearPresetFilters();
    setResetNotice('Todos los filtros se han vaciado. Mostrando el histórico completo.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Movimientos y evidencias
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Libro cronológico arraigado a facturas y comprobantes. Haz clic en cualquier fila para inspeccionar su soporte o editar notas.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoScan}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ScanLine className="w-4 h-4" />
          <span>Registrar o escanear</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px] relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar comercio, concepto o Nº factura..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <PeriodPickerButton
            year={selectedYear}
            month={monthFilter}
            allowAllYears={true}
            allowAllMonths={true}
            availableYears={availableYears}
            onApply={(nextYear, nextMonth) => {
              onYearChange(nextYear);
              setMonthFilter(nextMonth);
              setResetNotice(null);
            }}
          />

          <select
            aria-label="Filtrar por categoría"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategory | 'all')}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">Todas las categorías</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por alcance"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as ExpenseScope | 'all')}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">Todos los alcances</option>
            {(Object.keys(SCOPE_LABELS) as ExpenseScope[]).map((s) => (
              <option key={s} value={s}>
                {SCOPE_LABELS[s]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-slate-500" />
            <span>Limpiar filtros</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'Todos'],
                ['con_soporte', 'Con evidencia'],
                ['sin_soporte', 'Sin soporte'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setEvidenceFilter(key)}
                className={`px-3 py-1.5 font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  evidenceFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-slate-600">
            <span>
              <strong className="text-slate-900 font-mono-num">{filtered.length}</strong> movimientos ·
              Subtotal:{' '}
              <strong className="text-slate-900 font-mono-num">
                {formatCurrency(filteredTotal, profile.currency)}
              </strong>
            </span>
            {resetNotice ? (
              <span className="text-emerald-700 font-medium">{resetNotice}</span>
            ) : (
              hasActiveFilters && <span className="text-emerald-700 font-medium">Filtros activos</span>
            )}
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              No se encontraron movimientos con los filtros actuales.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Ajusta el mes, categoría o escanea una nueva factura para agregarla a este periodo.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Fecha</th>
                  <th className="py-3 px-4">Comercio y concepto</th>
                  <th className="py-3 px-4 whitespace-nowrap">Categoría y alcance</th>
                  <th className="py-3 px-4 whitespace-nowrap">Soporte</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Monto</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => {
                  const reimb = getReimbursableAmount(item);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap align-top">
                        {item.date}
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <button
                          type="button"
                          onClick={() => onInspectExpense(item)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="font-semibold text-slate-900 group-hover:text-emerald-700 transition-colors">
                            {item.merchant}
                          </p>
                          {item.description && (
                            <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                              {item.description}
                            </p>
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <p className="text-xs font-medium text-slate-800">{item.category}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {SCOPE_LABELS[item.scope]}
                          {reimb > 0 && (
                            <>
                              {' · '}
                              <span
                                className={
                                  item.reimbursementStatus === 'reembolsado'
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-amber-700 font-medium'
                                }
                              >
                                {REIMBURSEMENT_LABELS[item.reimbursementStatus]} (
                                {formatCurrency(reimb, profile.currency)})
                              </span>
                            </>
                          )}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {item.hasEvidence ? (
                          <div className="flex items-start gap-1.5 text-xs text-emerald-800">
                            <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                            <div>
                              <p className="font-medium">{DOC_TYPE_LABELS[item.documentType]}</p>
                              <p className="text-[11px] font-mono-num text-slate-500">
                                {item.invoiceNumber || (item.evidenceHash ? `SHA:${item.evidenceHash.slice(0, 8)}` : 'Verificado')}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs text-amber-700">
                            <FileWarning className="w-4 h-4 shrink-0" />
                            <span>Sin soporte</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap align-top">
                        {formatCurrency(item.amount, profile.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspectExpense(item)}
                            title="Ver factura y detalle"
                            className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {item.scope === 'extraordinario_compartido' &&
                            item.reimbursementStatus === 'pendiente' && (
                              <button
                                type="button"
                                onClick={() => void onMarkReimbursed(item)}
                                title="Marcar reembolso recibido"
                                className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}

                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteExpense(item);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                              >
                                Borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              title="Eliminar movimiento"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
