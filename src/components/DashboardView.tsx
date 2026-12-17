import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Database, RotateCcw, ScanLine, SlidersHorizontal } from 'lucide-react';
import { PeriodPickerButton } from './PeriodPickerButton';
import {
  AUDIT_MODE_LABELS,
  type AuditMode,
  type AuditProfile,
  CATEGORY_COLORS,
  type CurrencyCode,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseRecord,
  FIELD_LIMITS,
  formatCurrency,
  getReimbursableAmount,
  MONTH_NAMES,
  MONTH_SHORT_NAMES,
} from '../types/audit';

interface DashboardViewProps {
  profile: AuditProfile;
  expenses: ExpenseRecord[];
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  availableYears: number[];
  onPeriodChange: (year: number | 'all', month: number | 'all') => void;
  onResetFilters: () => void;
  onProfileChange: (patch: Partial<AuditProfile>) => void;
  onResetProfileParams: () => void;
  onSaveChanges: () => Promise<void>;
  hasUnsavedChanges: boolean;
  isSavingChanges: boolean;
  onGoScan: () => void;
  onFilterByCategory: (category: ExpenseCategory) => void;
  onFilterByMonth: (monthIndex: number) => void;
  onLoadSampleData: () => Promise<void>;
  isSeedingDemo: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  expenses,
  selectedYear,
  selectedMonth,
  availableYears,
  onPeriodChange,
  onResetFilters,
  onProfileChange,
  onResetProfileParams,
  onSaveChanges,
  hasUnsavedChanges,
  isSavingChanges,
  onGoScan,
  onFilterByCategory,
  onFilterByMonth,
  onLoadSampleData,
  isSeedingDemo,
}) => {
  const [filterFeedback, setFilterFeedback] = React.useState<string | null>(null);

  const chartYear = useMemo(() => {
    if (typeof selectedYear === 'number') return selectedYear;
    return availableYears[0] ?? new Date().getFullYear();
  }, [selectedYear, availableYears]);

  const yearExpenses = useMemo(
    () => expenses.filter((e) => e.date.startsWith(`${chartYear}-`)),
    [expenses, chartYear]
  );

  const periodExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedYear !== 'all' && !e.date.startsWith(`${selectedYear}-`)) return false;
      if (selectedMonth !== 'all') {
        const mm = String(selectedMonth + 1).padStart(2, '0');
        if (e.date.slice(5, 7) !== mm) return false;
      }
      return true;
    });
  }, [expenses, selectedYear, selectedMonth]);

  const activePeriodLabel = useMemo(() => {
    if (selectedYear === 'all' && selectedMonth === 'all') return 'Todos los periodos';
    if (selectedYear === 'all' && selectedMonth !== 'all') {
      return `${MONTH_NAMES[selectedMonth]} · Todos los años`;
    }
    if (selectedMonth === 'all') return String(selectedYear);
    return `${MONTH_NAMES[selectedMonth]} ${selectedYear}`;
  }, [selectedYear, selectedMonth]);

  const kpis = useMemo(() => {
    const totalYear = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
    const backedCount = periodExpenses.filter((e) => e.hasEvidence).length;
    const backedAmount = periodExpenses
      .filter((e) => e.hasEvidence)
      .reduce((sum, e) => sum + e.amount, 0);
    const coveragePct =
      periodExpenses.length > 0 ? Math.round((backedCount / periodExpenses.length) * 100) : 0;

    const currentMonthPrefix = `${chartYear}-${String(
      selectedMonth === 'all' ? new Date().getMonth() + 1 : selectedMonth + 1
    ).padStart(2, '0')}`;
    const currentMonthTotal = yearExpenses
      .filter((e) => e.date.startsWith(currentMonthPrefix))
      .reduce((sum, e) => sum + e.amount, 0);

    const activeMonths = new Set(periodExpenses.map((e) => e.date.slice(0, 7))).size;
    const monthlyAvg = activeMonths > 0 ? Math.round(totalYear / activeMonths) : 0;

    const pendingReimb = periodExpenses
      .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'pendiente')
      .reduce((sum, e) => sum + getReimbursableAmount(e), 0);

    const completedReimb = periodExpenses
      .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'reembolsado')
      .reduce((sum, e) => sum + getReimbursableAmount(e), 0);

    return {
      totalYear,
      backedCount,
      backedAmount,
      coveragePct,
      currentMonthTotal,
      monthlyAvg,
      pendingReimb,
      completedReimb,
    };
  }, [periodExpenses, yearExpenses, chartYear, selectedMonth]);

  const monthlyChartData = useMemo(() => {
    return MONTH_SHORT_NAMES.map((label, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      const prefix = `${chartYear}-${mm}`;
      const items = yearExpenses.filter((e) => e.date.startsWith(prefix));
      const ordinaria = items
        .filter((e) => e.scope === 'cuota_ordinaria')
        .reduce((a, b) => a + b.amount, 0);
      const extraordinario = items
        .filter((e) => e.scope === 'extraordinario_compartido')
        .reduce((a, b) => a + b.amount, 0);
      const personal = items
        .filter((e) => e.scope === 'personal')
        .reduce((a, b) => a + b.amount, 0);
      const conSoporte = items.filter((e) => e.hasEvidence).reduce((a, b) => a + b.amount, 0);
      const sinSoporte = items.filter((e) => !e.hasEvidence).reduce((a, b) => a + b.amount, 0);
      return {
        monthIndex: idx,
        mes: label,
        ordinaria,
        extraordinario,
        personal,
        total: ordinaria + extraordinario + personal,
        conSoporte,
        sinSoporte,
      };
    });
  }, [yearExpenses, chartYear]);

  const categoryChartData = useMemo(() => {
    const total = periodExpenses.reduce((a, b) => a + b.amount, 0);
    return EXPENSE_CATEGORIES.map((category) => {
      const sum = periodExpenses
        .filter((e) => e.category === category)
        .reduce((a, b) => a + b.amount, 0);
      return {
        name: category,
        value: sum,
        pct: total > 0 ? Math.round((sum / total) * 1000) / 10 : 0,
        color: CATEGORY_COLORS[category],
      };
    })
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [periodExpenses]);

  const annualComparisonData = useMemo(() => {
    const yearsSet = new Set<number>([chartYear - 1, chartYear]);
    for (const e of expenses) {
      const y = Number(e.date.slice(0, 4));
      if (y >= 2020 && y <= 2100) yearsSet.add(y);
    }
    return Array.from(yearsSet)
      .sort((a, b) => a - b)
      .map((yr) => {
        const items = expenses.filter((e) => e.date.startsWith(`${yr}-`));
        const conEvidencia = items.filter((e) => e.hasEvidence).reduce((a, b) => a + b.amount, 0);
        const sinEvidencia = items.filter((e) => !e.hasEvidence).reduce((a, b) => a + b.amount, 0);
        const total = conEvidencia + sinEvidencia;
        const pctRespaldo = items.length > 0 ? Math.round((items.filter((e) => e.hasEvidence).length / items.length) * 100) : 0;
        return {
          anio: String(yr),
          conEvidencia,
          sinEvidencia,
          total,
          pctRespaldo,
        };
      });
  }, [expenses, chartYear]);

  return (
    <div className="space-y-8">
      {/* Header row with year selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Panel de auditoría financiera
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Seguimiento integral de movimientos, evidencias verificables y cumplimiento de cuota alimentaria o presupuesto.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <PeriodPickerButton
            year={selectedYear}
            month={selectedMonth}
            allowAllYears={true}
            allowAllMonths={true}
            availableYears={availableYears}
            onApply={(nextYear, nextMonth) => {
              onPeriodChange(nextYear, nextMonth);
              setFilterFeedback(null);
            }}
          />
          <button
            type="button"
            onClick={() => {
              onResetFilters();
              setFilterFeedback('Filtros limpiados — mostrando todos los periodos.');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-slate-500" />
            <span>Limpiar filtros</span>
          </button>
        </div>
      </div>

      {filterFeedback && (
        <div
          role="status"
          className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-900 flex items-center justify-between gap-2"
        >
          <span>{filterFeedback}</span>
          <button
            type="button"
            onClick={() => setFilterFeedback(null)}
            className="text-emerald-700 hover:underline cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* KPI Strip — flat hairline divided, zero nested cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total auditado ({activePeriodLabel})</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
            {formatCurrency(kpis.totalYear, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {periodExpenses.length} movimientos · Promedio {formatCurrency(kpis.monthlyAvg, profile.currency)}/mes
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Respaldo documental</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700 font-mono-num">
            {kpis.coveragePct}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {kpis.backedCount} de {periodExpenses.length} con soporte ·{' '}
            <span className="font-mono-num">{formatCurrency(kpis.backedAmount, profile.currency)}</span>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Cuota mensual pactada</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
            {formatCurrency(profile.monthlyQuota, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Mes actual:{' '}
            <span className="font-mono-num font-medium text-slate-700">
              {formatCurrency(kpis.currentMonthTotal, profile.currency)}
            </span>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Reembolsos extraordinarios</p>
          <p className="mt-2 text-2xl font-bold text-amber-700 font-mono-num">
            {formatCurrency(kpis.pendingReimb, profile.currency)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Pendiente · Recibido:{' '}
            <span className="font-mono-num text-emerald-700">
              {formatCurrency(kpis.completedReimb, profile.currency)}
            </span>
          </p>
        </div>
      </div>

      {/* Empty State or Interactive Charts */}
      {expenses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="text-lg font-bold text-slate-900">
            Comienza a construir tu historial financiero verificable
          </h2>
          <p className="mt-2 max-w-xl mx-auto text-sm text-slate-600 leading-relaxed">
            Escanea tu primera factura, recibo térmico o comprobante de transferencia para clasificarlo automáticamente, o carga un conjunto realista de 9 movimientos de ejemplo para explorar los gráficos y reportes PDF/Excel.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoScan}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              <span>Escanear primera factura</span>
            </button>
            <button
              type="button"
              disabled={isSeedingDemo}
              onClick={onLoadSampleData}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>{isSeedingDemo ? 'Cargando ejemplos...' : 'Cargar datos de ejemplo'}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Charts Row 1: Monthly Stacked Bar + Category Donut */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Evolución mensual de gastos ({chartYear})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Haz clic en cualquier mes para inspeccionar sus movimientos y facturas.
                  </p>
                </div>
                {profile.monthlyQuota > 0 && (
                  <span className="text-xs text-slate-500 font-mono-num">
                    Línea guía: {formatCurrency(profile.monthlyQuota, profile.currency)}/mes
                  </span>
                )}
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={monthlyChartData}
                    margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
                    onClick={(state) => {
                      if (state && typeof state.activeTooltipIndex === 'number') {
                        onFilterByMonth(state.activeTooltipIndex);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) =>
                        v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                      }
                    />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) => [
                        formatCurrency(Number(value) || 0, profile.currency),
                        String(name),
                      ]}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                    {profile.monthlyQuota > 0 && (
                      <ReferenceLine
                        y={profile.monthlyQuota}
                        stroke="#0F172A"
                        strokeDasharray="4 4"
                        strokeOpacity={0.5}
                      />
                    )}
                    <Bar
                      dataKey="ordinaria"
                      name="Cuota ordinaria"
                      stackId="a"
                      fill="#047857"
                      radius={[0, 0, 0, 0]}
                      className="cursor-pointer"
                    />
                    <Bar
                      dataKey="extraordinario"
                      name="Extraordinario compartido"
                      stackId="a"
                      fill="#0369A1"
                      radius={[0, 0, 0, 0]}
                      className="cursor-pointer"
                    />
                    <Bar
                      dataKey="personal"
                      name="Gasto personal"
                      stackId="a"
                      fill="#64748B"
                      radius={[4, 4, 0, 0]}
                      className="cursor-pointer"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Distribución por categoría
                </h2>
                <p className="text-xs text-slate-500">
                  Selecciona una categoría para filtrar el libro de movimientos.
                </p>
              </div>

              {categoryChartData.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-12">
                  Sin movimientos en {activePeriodLabel}.
                </div>
              ) : (
                <>
                  <div className="h-52 w-full mt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={2}
                          onClick={(entry) => {
                            if (entry?.name) {
                              onFilterByCategory(entry.name as ExpenseCategory);
                            }
                          }}
                          className="cursor-pointer"
                        >
                          {categoryChartData.map((item) => (
                            <Cell key={item.name} fill={item.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value: unknown) =>
                            formatCurrency(Number(value) || 0, profile.currency)
                          }
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            borderColor: '#CBD5E1',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    {categoryChartData.slice(0, 5).map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => onFilterByCategory(item.name as ExpenseCategory)}
                        className="w-full flex items-center justify-between text-xs hover:bg-slate-50 px-2 py-1 rounded transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 text-slate-700 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="font-mono-num text-slate-900 font-medium shrink-0 ml-2">
                          {formatCurrency(item.value, profile.currency)} ({item.pct}%)
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Charts Row 2: Annual Comparison & Evidence Audit Coverage */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Comparativa anual y cobertura de evidencias
                </h2>
                <p className="text-xs text-slate-500">
                  Relación entre montos respaldados con factura/comprobante frente a movimientos sin soporte y porcentaje de respaldo por año.
                </p>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={annualComparisonData}
                  margin={{ top: 10, right: 20, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="anio" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#047857' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      const label = String(name);
                      if (label.includes('%')) return [`${Number(value) || 0}%`, label];
                      return [formatCurrency(Number(value) || 0, profile.currency), label];
                    }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#CBD5E1',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="conEvidencia"
                    name="Respaldado con evidencia"
                    fill="#047857"
                    barSize={44}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="sinEvidencia"
                    name="Sin soporte adjunto"
                    fill="#D97706"
                    barSize={44}
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="pctRespaldo"
                    name="% Cobertura documental"
                    stroke="#0F172A"
                    strokeWidth={2}
                    dot={{ r: 4, fill: '#0F172A' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {/* Audit Configuration Section (explicitly saved via Guardar cambios) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Parámetros del perfil de auditoría
              </h2>
              <p className="text-xs text-slate-500">
                Estos datos aparecen en tus informes PDF y Excel. Pulsa «Guardar cambios» para confirmarlos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onResetProfileParams();
                setFilterFeedback('Parámetros del perfil vaciados. Pulsa «Guardar cambios» para confirmar.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-slate-500" />
              <span>Limpiar parámetros</span>
            </button>
            <button
              type="button"
              onClick={onSaveChanges}
              disabled={isSavingChanges || !hasUnsavedChanges}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{isSavingChanges ? 'Guardando...' : hasUnsavedChanges ? 'Guardar cambios' : 'Cambios guardados'}</span>
              {hasUnsavedChanges && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cfg-holder" className="block text-xs font-medium text-slate-700 mb-1">
              Nombre del titular / responsable
            </label>
            <input
              id="cfg-holder"
              type="text"
              maxLength={FIELD_LIMITS.holderName}
              value={profile.holderName}
              onChange={(e) => onProfileChange({ holderName: e.target.value })}
              placeholder="Ej. Laura Martínez"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="cfg-mode" className="block text-xs font-medium text-slate-700 mb-1">
              Modalidad de auditoría
            </label>
            <select
              id="cfg-mode"
              value={profile.auditMode}
              onChange={(e) => onProfileChange({ auditMode: e.target.value as AuditMode })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              {(Object.keys(AUDIT_MODE_LABELS) as AuditMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {AUDIT_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cfg-currency" className="block text-xs font-medium text-slate-700 mb-1">
              Moneda de reportes
            </label>
            <select
              id="cfg-currency"
              value={profile.currency}
              onChange={(e) => onProfileChange({ currency: e.target.value as CurrencyCode })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            >
              <option value="COP">COP — Peso colombiano ($)</option>
              <option value="USD">USD — Dólar estadounidense ($)</option>
              <option value="MXN">MXN — Peso mexicano ($)</option>
              <option value="EUR">EUR — Euro (€)</option>
            </select>
          </div>

          <div>
            <label htmlFor="cfg-beneficiary" className="block text-xs font-medium text-slate-700 mb-1">
              Beneficiario (hijo/a o núcleo familiar)
            </label>
            <input
              id="cfg-beneficiary"
              type="text"
              maxLength={FIELD_LIMITS.beneficiaryName}
              value={profile.beneficiaryName}
              onChange={(e) => onProfileChange({ beneficiaryName: e.target.value })}
              placeholder="Ej. Matías Gómez"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="cfg-coparent" className="block text-xs font-medium text-slate-700 mb-1">
              Contraparte (otro progenitor / auditor)
            </label>
            <input
              id="cfg-coparent"
              type="text"
              maxLength={FIELD_LIMITS.coParentName}
              value={profile.coParentName}
              onChange={(e) => onProfileChange({ coParentName: e.target.value })}
              placeholder="Ej. Carlos Gómez"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cfg-quota" className="block text-xs font-medium text-slate-700 mb-1">
                Cuota / meta mensual
              </label>
              <input
                id="cfg-quota"
                type="number"
                min="0"
                value={profile.monthlyQuota}
                onChange={(e) =>
                  onProfileChange({ monthlyQuota: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label htmlFor="cfg-split" className="block text-xs font-medium text-slate-700 mb-1">
                % Extraordinario
              </label>
              <input
                id="cfg-split"
                type="number"
                min="0"
                max="100"
                value={profile.sharedSplitPercent}
                onChange={(e) =>
                  onProfileChange({
                    sharedSplitPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
