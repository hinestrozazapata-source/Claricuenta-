import React, { useMemo, useState } from 'react';
import {
  Eye,
  FileDown,
  FileSpreadsheet,
  Loader2,
  FileCheck2,
  FileWarning,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { PeriodPickerButton } from './PeriodPickerButton';
import {
  AUDIT_MODE_LABELS,
  type AuditProfile,
  DOC_TYPE_LABELS,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseScope,
  formatCurrency,
  getReimbursableAmount,
  MONTH_NAMES,
  REIMBURSEMENT_LABELS,
  SCOPE_LABELS,
} from '../types/audit';
import {
  DEFAULT_REPORT_VISIBILITY,
  exportAuditToExcel,
  exportAuditToPDF,
  type ReportVisibilityConfig,
} from '../lib/exportReports';

interface ReportsViewProps {
  profile: AuditProfile;
  expenses: ExpenseRecord[];
  selectedYear: number | 'all';
  availableYears: number[];
  onYearChange: (year: number | 'all') => void;
  onInspectExpense: (expense: ExpenseRecord) => void;
  onReportExported?: () => void;
}

type ReportPeriodMode = 'mensual' | 'anual' | 'historico';

const ALL_SCOPES: ExpenseScope[] = ['cuota_ordinaria', 'extraordinario_compartido', 'personal'];

export const ReportsView: React.FC<ReportsViewProps> = ({
  profile,
  expenses,
  selectedYear,
  availableYears,
  onYearChange,
  onInspectExpense,
  onReportExported,
}) => {
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('mensual');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(new Date().getMonth());
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  // Customizable report sections & content filters
  const [showCustomizer, setShowCustomizer] = useState(true);
  const [visibility, setVisibility] = useState<ReportVisibilityConfig>({
    ...DEFAULT_REPORT_VISIBILITY,
  });
  const [includedScopes, setIncludedScopes] = useState<ExpenseScope[]>([...ALL_SCOPES]);
  const [includedCategories, setIncludedCategories] = useState<ExpenseCategory[]>([
    ...EXPENSE_CATEGORIES,
  ]);
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | 'con_soporte' | 'sin_soporte'>('all');

  const matrixYear =
    typeof selectedYear === 'number' ? selectedYear : (availableYears[0] ?? new Date().getFullYear());

  const periodExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        if (periodMode !== 'historico') {
          if (selectedYear !== 'all' && !e.date.startsWith(`${selectedYear}-`)) return false;
          if (periodMode === 'mensual' && selectedMonth !== 'all') {
            const mm = String(selectedMonth + 1).padStart(2, '0');
            if (e.date.slice(5, 7) !== mm) return false;
          }
        }
        if (!includedScopes.includes(e.scope)) return false;
        if (!includedCategories.includes(e.category)) return false;
        if (evidenceFilter === 'con_soporte' && !e.hasEvidence) return false;
        if (evidenceFilter === 'sin_soporte' && e.hasEvidence) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [
    expenses,
    periodMode,
    selectedYear,
    selectedMonth,
    includedScopes,
    includedCategories,
    evidenceFilter,
  ]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'historico' || (selectedYear === 'all' && selectedMonth === 'all')) {
      return 'Histórico completo';
    }
    if (periodMode === 'anual' || selectedMonth === 'all') {
      return selectedYear === 'all' ? 'Todos los años' : `Año ${selectedYear}`;
    }
    if (selectedYear === 'all') {
      return `${MONTH_NAMES[selectedMonth]} (Todos los años)`;
    }
    return `${MONTH_NAMES[selectedMonth]} ${selectedYear}`;
  }, [periodMode, selectedYear, selectedMonth]);

  const fileSlug = useMemo(() => {
    if (periodMode === 'historico' || (selectedYear === 'all' && selectedMonth === 'all')) {
      return 'Historico_Completo';
    }
    if (periodMode === 'anual' || selectedMonth === 'all') {
      return `Anual_${selectedYear === 'all' ? 'Todos' : selectedYear}`;
    }
    return `${selectedYear === 'all' ? 'Todos' : selectedYear}_${String(selectedMonth + 1).padStart(2, '0')}`;
  }, [periodMode, selectedYear, selectedMonth]);

  const stats = useMemo(() => {
    const total = periodExpenses.reduce((a, b) => a + b.amount, 0);
    const backedItems = periodExpenses.filter((e) => e.hasEvidence);
    const backedTotal = backedItems.reduce((a, b) => a + b.amount, 0);
    const coveragePct =
      periodExpenses.length > 0 ? Math.round((backedItems.length / periodExpenses.length) * 100) : 0;
    const ordinary = periodExpenses
      .filter((e) => e.scope === 'cuota_ordinaria')
      .reduce((a, b) => a + b.amount, 0);
    const extraordinary = periodExpenses
      .filter((e) => e.scope === 'extraordinario_compartido')
      .reduce((a, b) => a + b.amount, 0);
    const personal = periodExpenses
      .filter((e) => e.scope === 'personal')
      .reduce((a, b) => a + b.amount, 0);
    const reimbPending = periodExpenses
      .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'pendiente')
      .reduce((a, b) => a + getReimbursableAmount(b), 0);
    const reimbDone = periodExpenses
      .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'reembolsado')
      .reduce((a, b) => a + getReimbursableAmount(b), 0);

    return {
      total,
      backedCount: backedItems.length,
      backedTotal,
      coveragePct,
      ordinary,
      extraordinary,
      personal,
      reimbPending,
      reimbDone,
    };
  }, [periodExpenses]);

  const categoryBreakdown = useMemo(() => {
    return EXPENSE_CATEGORIES.map((category) => {
      const items = periodExpenses.filter((e) => e.category === category);
      const total = items.reduce((a, b) => a + b.amount, 0);
      const pct = stats.total > 0 ? Math.round((total / stats.total) * 1000) / 10 : 0;
      return { category, count: items.length, total, pct };
    })
      .filter((c) => c.count > 0)
      .sort((a, b) => b.total - a.total);
  }, [periodExpenses, stats.total]);

  const annualMatrix = useMemo(() => {
    return MONTH_NAMES.map((name, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      const items = periodExpenses.filter((e) => e.date.startsWith(`${matrixYear}-${mm}`));
      return {
        month: name,
        count: items.length,
        ordinaria: items
          .filter((e) => e.scope === 'cuota_ordinaria')
          .reduce((a, b) => a + b.amount, 0),
        extraordinario: items
          .filter((e) => e.scope === 'extraordinario_compartido')
          .reduce((a, b) => a + b.amount, 0),
        personal: items
          .filter((e) => e.scope === 'personal')
          .reduce((a, b) => a + b.amount, 0),
        total: items.reduce((a, b) => a + b.amount, 0),
        evidences: items.filter((e) => e.hasEvidence).length,
      };
    });
  }, [periodExpenses, matrixYear]);

  const toggleVisibility = (key: keyof ReportVisibilityConfig) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleScope = (scope: ExpenseScope) => {
    setIncludedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const toggleCategory = (cat: ExpenseCategory) => {
    setIncludedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleResetAllFilters = () => {
    setPeriodMode('historico');
    onYearChange('all');
    setSelectedMonth('all');
    setIncludedScopes([...ALL_SCOPES]);
    setIncludedCategories([...EXPENSE_CATEGORIES]);
    setEvidenceFilter('all');
    setVisibility({ ...DEFAULT_REPORT_VISIBILITY });
    setExportFeedback(
      'Filtros y parámetros del reporte limpiados — mostrando toda la información disponible.'
    );
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    setExportFeedback(null);
    try {
      await exportAuditToPDF({
        periodLabel,
        fileSlug,
        profile,
        expenses: periodExpenses,
        yearForMatrix: matrixYear,
        visibility,
      });
      setExportFeedback(`PDF descargado: ClariCuenta_Auditoria_${fileSlug}.pdf`);
      onReportExported?.();
    } catch (err) {
      setExportFeedback(
        err instanceof Error ? err.message : 'No se pudo generar el archivo PDF.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = () => {
    setExportFeedback(null);
    try {
      exportAuditToExcel({
        periodLabel,
        fileSlug,
        profile,
        expenses: periodExpenses,
        yearForMatrix: matrixYear,
        visibility,
      });
      setExportFeedback(`Excel descargado: ClariCuenta_Auditoria_${fileSlug}.xlsx`);
      onReportExported?.();
    } catch (err) {
      setExportFeedback(
        err instanceof Error ? err.message : 'No se pudo generar el archivo Excel.'
      );
    }
  };

  const sectionToggleOptions: { key: keyof ReportVisibilityConfig; label: string }[] = [
    { key: 'showProfileHeader', label: 'Datos del perfil' },
    { key: 'showSummary', label: 'Resumen ejecutivo (KPIs)' },
    { key: 'showCategories', label: 'Desglose por categoría' },
    { key: 'showAnnualMatrix', label: 'Matriz mensual (Ene–Dic)' },
    { key: 'showMovementsTable', label: 'Detalle de movimientos' },
    { key: 'showReimbursementInfo', label: 'Reembolsos extraordinarios' },
    { key: 'showEvidenceDetails', label: 'Soporte y huellas SHA-256' },
    { key: 'includeEvidenceAppendix', label: 'Anexo fotográfico (PDF)' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Reportes mensuales y anuales
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Personaliza exactamente qué secciones, categorías y alcances deseas visualizar en pantalla y exportar a PDF o Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {exportingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4" />
            )}
            <span>Exportar PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Exportar Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {exportFeedback && (
        <div
          role="status"
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900 flex items-center justify-between gap-3"
        >
          <span>{exportFeedback}</span>
          <button
            type="button"
            onClick={() => setExportFeedback(null)}
            className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Period Selector & Reset Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['mensual', 'Reporte mensual'],
              ['anual', 'Reporte anual'],
              ['historico', 'Histórico completo'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setPeriodMode(mode);
                if (mode === 'mensual' && selectedMonth === 'all') {
                  setSelectedMonth(new Date().getMonth());
                }
                if (mode !== 'historico' && selectedYear === 'all') {
                  onYearChange(new Date().getFullYear());
                }
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                periodMode === mode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PeriodPickerButton
            year={periodMode === 'historico' ? 'all' : selectedYear}
            month={periodMode === 'mensual' ? selectedMonth : 'all'}
            allowAllYears={true}
            allowAllMonths={true}
            availableYears={availableYears}
            onApply={(nextYear, nextMonth) => {
              onYearChange(nextYear);
              setSelectedMonth(nextMonth);
              if (nextYear === 'all' && nextMonth === 'all') {
                setPeriodMode('historico');
              } else if (nextMonth === 'all') {
                setPeriodMode('anual');
              } else {
                setPeriodMode('mensual');
              }
            }}
          />

          <button
            type="button"
            onClick={() => setShowCustomizer((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showCustomizer
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 text-emerald-700" />
            <span>Elegir información</span>
          </button>

          <button
            type="button"
            onClick={handleResetAllFilters}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-slate-500" />
            <span>Limpiar filtros</span>
          </button>
        </div>
      </div>

      {/* Report Information Selector Panel */}
      {showCustomizer && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Información a mostrar y exportar en el reporte
              </h2>
              <p className="text-xs text-slate-500">
                Marca o desmarca las secciones, alcances y categorías que deseas incluir en la vista previa, PDF y Excel.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setVisibility({ ...DEFAULT_REPORT_VISIBILITY })}
                className="text-emerald-700 font-medium hover:underline cursor-pointer"
              >
                Marcar todas las secciones
              </button>
            </div>
          </div>

          {/* 1. Sections checkboxes */}
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2.5">
              1. Secciones y columnas del informe
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {sectionToggleOptions.map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={visibility[opt.key]}
                    onChange={() => toggleVisibility(opt.key)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 2. Scopes & Evidence */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-3 border-t border-slate-100">
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-2">2. Alcances a incluir</p>
              <div className="flex flex-wrap gap-3">
                {ALL_SCOPES.map((sc) => (
                  <label
                    key={sc}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={includedScopes.includes(sc)}
                      onChange={() => toggleScope(sc)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>{SCOPE_LABELS[sc]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-2">
                3. Filtro por respaldo documental
              </p>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                {(
                  [
                    ['all', 'Todos'],
                    ['con_soporte', 'Solo con evidencia'],
                    ['sin_soporte', 'Solo sin soporte'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setEvidenceFilter(val)}
                    className={`px-3 py-1 font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      evidenceFilter === val
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Categories checkboxes */}
          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="text-xs font-semibold text-slate-700">
                4. Categorías incluidas ({includedCategories.length}/{EXPENSE_CATEGORIES.length})
              </p>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setIncludedCategories([...EXPENSE_CATEGORIES])}
                  className="text-emerald-700 font-medium hover:underline cursor-pointer"
                >
                  Todas
                </button>
                <button
                  type="button"
                  onClick={() => setIncludedCategories([])}
                  className="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                >
                  Ninguna
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {EXPENSE_CATEGORIES.map((cat) => (
                <label
                  key={cat}
                  className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={includedCategories.includes(cat)}
                    onChange={() => toggleCategory(cat)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span className="truncate">{cat}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Profile Header Block (Conditional) */}
      {visibility.showProfileHeader && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 text-sm">
              Encabezado de auditoría — {periodLabel}
            </p>
            <p>
              Titular: <strong className="text-slate-800">{profile.holderName || 'No especificado'}</strong> · Modalidad:{' '}
              <strong className="text-slate-800">{AUDIT_MODE_LABELS[profile.auditMode]}</strong> · Beneficiario:{' '}
              <strong className="text-slate-800">{profile.beneficiaryName || 'No especificado'}</strong>
              {profile.coParentName ? ` · Contraparte: ${profile.coParentName}` : ''}
            </p>
          </div>
          <div className="text-right font-mono-num">
            <p className="text-slate-500">Cuota pactada</p>
            <p className="text-sm font-bold text-slate-900">
              {formatCurrency(profile.monthlyQuota, profile.currency)}
            </p>
          </div>
        </div>
      )}

      {/* Report Summary Strip (Conditional) */}
      {visibility.showSummary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Total — {periodLabel}</p>
            <p className="mt-2 text-xl font-bold font-mono-num text-slate-900">
              {formatCurrency(stats.total, profile.currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{periodExpenses.length} movimientos</p>
          </div>

          {visibility.showEvidenceDetails && (
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Con evidencia documental</p>
              <p className="mt-2 text-xl font-bold font-mono-num text-emerald-700">
                {formatCurrency(stats.backedTotal, profile.currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {stats.backedCount} soportes ({stats.coveragePct}% cobertura)
              </p>
            </div>
          )}

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Cuota ordinaria / Personal</p>
            <p className="mt-2 text-xl font-bold font-mono-num text-slate-900">
              {formatCurrency(stats.ordinary, profile.currency)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Personal: {formatCurrency(stats.personal, profile.currency)}
            </p>
          </div>

          {visibility.showReimbursementInfo && (
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Extraordinario compartido</p>
              <p className="mt-2 text-xl font-bold font-mono-num text-amber-700">
                {formatCurrency(stats.reimbPending, profile.currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Por reembolsar · Recibido: {formatCurrency(stats.reimbDone, profile.currency)}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Category Summary Table (Conditional) */}
      {visibility.showCategories && categoryBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Desglose por categoría ({periodLabel})
          </h2>
          <div className="space-y-3">
            {categoryBreakdown.map((row) => (
              <div key={row.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">
                    {row.category}{' '}
                    <span className="text-slate-400 font-normal">· {row.count} mov.</span>
                  </span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {formatCurrency(row.total, profile.currency)} ({row.pct}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 rounded-full"
                    style={{ width: `${Math.min(100, row.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Annual 12-Month Matrix (Conditional) */}
      {visibility.showAnnualMatrix && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Matriz mensual consolidada — {matrixYear}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Mes</th>
                  <th className="py-3 px-4 text-right">Cuota ordinaria</th>
                  <th className="py-3 px-4 text-right">Extraordinario</th>
                  <th className="py-3 px-4 text-right">Personal</th>
                  {visibility.showEvidenceDetails && (
                    <th className="py-3 px-4 text-right">Soportes</th>
                  )}
                  <th className="py-3 px-4 text-right">Total mes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {annualMatrix.map((m) => (
                  <tr key={m.month} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-800">{m.month}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatCurrency(m.ordinaria, profile.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatCurrency(m.extraordinario, profile.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                      {formatCurrency(m.personal, profile.currency)}
                    </td>
                    {visibility.showEvidenceDetails && (
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">
                        {m.evidences}/{m.count}
                      </td>
                    )}
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {formatCurrency(m.total, profile.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Evidence-Linked Itemized Schedule (Conditional) */}
      {visibility.showMovementsTable && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Relación de gastos seleccionados ({periodExpenses.length})
              </h2>
              <p className="text-xs text-slate-500">
                {visibility.includeEvidenceAppendix
                  ? 'Al exportar a PDF se incluirá el anexo fotográfico de las facturas adjuntas.'
                  : 'El anexo fotográfico de facturas está desactivado para esta exportación.'}
              </p>
            </div>
          </div>

          {periodExpenses.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No hay movimientos que coincidan con los filtros actuales para {periodLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Fecha</th>
                    <th className="py-3 px-4">Comercio / Concepto</th>
                    <th className="py-3 px-4">Categoría · Alcance</th>
                    {visibility.showEvidenceDetails && (
                      <th className="py-3 px-4">Factura / Evidencia</th>
                    )}
                    {visibility.showReimbursementInfo && (
                      <th className="py-3 px-4 text-right">Reembolso</th>
                    )}
                    <th className="py-3 px-4 text-right">Monto</th>
                    <th className="py-3 px-4 text-right">Soporte</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periodExpenses.map((e) => {
                    const reimb = getReimbursableAmount(e);
                    return (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                          {e.date}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{e.merchant}</p>
                          {e.description && (
                            <p className="text-slate-500 line-clamp-1">{e.description}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                          {e.category} · {SCOPE_LABELS[e.scope]}
                        </td>
                        {visibility.showEvidenceDetails && (
                          <td className="py-3 px-4 whitespace-nowrap">
                            {e.hasEvidence ? (
                              <span className="inline-flex items-center gap-1.5 text-emerald-800">
                                <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {DOC_TYPE_LABELS[e.documentType]}
                                  {e.invoiceNumber ? ` #${e.invoiceNumber}` : ''}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-amber-700">
                                <FileWarning className="w-3.5 h-3.5 shrink-0" />
                                <span>Sin soporte</span>
                              </span>
                            )}
                          </td>
                        )}
                        {visibility.showReimbursementInfo && (
                          <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap text-slate-700">
                            {reimb > 0
                              ? `${formatCurrency(reimb, profile.currency)} (${REIMBURSEMENT_LABELS[e.reimbursementStatus]})`
                              : '—'}
                          </td>
                        )}
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(e.amount, profile.currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onInspectExpense(e)}
                            className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Ver</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
