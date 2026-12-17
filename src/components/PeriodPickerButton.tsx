import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Check, ChevronDown, X } from 'lucide-react';
import { MONTH_NAMES, MONTH_SHORT_NAMES } from '../types/audit';

interface PeriodPickerButtonProps {
  year: number | 'all';
  month: number | 'all';
  allowAllYears?: boolean;
  allowAllMonths?: boolean;
  availableYears?: number[];
  onApply: (nextYear: number | 'all', nextMonth: number | 'all') => void;
  labelPrefix?: string;
}

function parseMonthInput(raw: string, allowAllMonths: boolean): number | 'all' | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!cleaned) {
    return allowAllMonths ? 'all' : null;
  }

  if (
    allowAllMonths &&
    (cleaned === 'todos' || cleaned === 'all' || cleaned === 'todo' || cleaned === 'anio completo')
  ) {
    return 'all';
  }

  const num = Number(cleaned);
  if (Number.isInteger(num) && num >= 1 && num <= 12) {
    return num - 1;
  }

  const matchIdx = MONTH_NAMES.findIndex((name, idx) => {
    const normFull = name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const normShort = MONTH_SHORT_NAMES[idx]
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return normFull.startsWith(cleaned) || normShort === cleaned;
  });

  return matchIdx >= 0 ? matchIdx : null;
}

export const PeriodPickerButton: React.FC<PeriodPickerButtonProps> = ({
  year,
  month,
  allowAllYears = true,
  allowAllMonths = true,
  availableYears = [],
  onApply,
  labelPrefix,
}) => {
  const [open, setOpen] = useState(false);
  const [yearInput, setYearInput] = useState(year === 'all' ? '' : String(year));
  const [monthInput, setMonthInput] = useState(month === 'all' ? '' : MONTH_NAMES[month]);
  const [draftMonth, setDraftMonth] = useState<number | 'all'>(month);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setYearInput(year === 'all' ? '' : String(year));
    setDraftMonth(month);
    setMonthInput(month === 'all' ? '' : MONTH_NAMES[month]);
    setError(null);
  }, [year, month, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleMonthTextChange = (val: string) => {
    setMonthInput(val);
    setError(null);
    const parsed = parseMonthInput(val, allowAllMonths);
    if (parsed !== null) {
      setDraftMonth(parsed);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let resolvedYear: number | 'all' = 'all';
    if (yearInput.trim() === '') {
      if (!allowAllYears) {
        setError('Escribe un año válido entre 2000 y 2100.');
        return;
      }
      resolvedYear = 'all';
    } else {
      const parsedYear = Number(yearInput.trim());
      if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
        setError('Escribe un año válido entre 2000 y 2100.');
        return;
      }
      resolvedYear = parsedYear;
    }

    let resolvedMonth: number | 'all' = draftMonth;
    if (monthInput.trim() !== '') {
      const parsed = parseMonthInput(monthInput, allowAllMonths);
      if (parsed === null) {
        setError('Escribe un mes válido (ej. Marzo o 03) o selecciónalo abajo.');
        return;
      }
      resolvedMonth = parsed;
    } else if (allowAllMonths) {
      resolvedMonth = 'all';
    } else if (resolvedMonth === 'all') {
      resolvedMonth = new Date().getMonth();
    }

    onApply(resolvedYear, resolvedMonth);
    setOpen(false);
  };

  const buttonText = (() => {
    const prefix = labelPrefix ? `${labelPrefix}: ` : '';
    if (year === 'all' && month === 'all') {
      return `${prefix}Año y mes (Todos)`;
    }
    if (year === 'all' && month !== 'all') {
      return `${prefix}${MONTH_NAMES[month]} · Todos los años`;
    }
    if (month === 'all') {
      return `${prefix}${year} · Todo el año`;
    }
    return `${prefix}${MONTH_NAMES[month]} ${year}`;
  })();

  const quickYears = Array.from(
    new Set([
      new Date().getFullYear(),
      new Date().getFullYear() - 1,
      ...(typeof year === 'number' ? [year] : []),
      ...availableYears,
    ])
  )
    .filter((y) => y >= 2000 && y <= 2100)
    .sort((a, b) => b - a)
    .slice(0, 5);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
        <span className="font-mono-num">{buttonText}</span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Seleccionar o escribir año y mes"
          className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl p-4 z-40"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Seleccionar o escribir año y mes
              </h3>
              <p className="text-xs text-slate-500">
                Escribe los valores directamente o elígelos con un clic.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar selector de periodo"
              className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-3 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Escribir año
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={yearInput}
                  onChange={(e) => {
                    setYearInput(e.target.value);
                    setError(null);
                  }}
                  placeholder={allowAllYears ? 'Todos (o ej. 2026)' : 'Ej. 2026'}
                  className="w-full px-3 py-1.5 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Escribir mes (nombre o 1-12)
                </label>
                <input
                  type="text"
                  value={monthInput}
                  onChange={(e) => handleMonthTextChange(e.target.value)}
                  placeholder={allowAllMonths ? 'Todos (o ej. Marzo)' : 'Ej. Marzo o 03'}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>

            {/* Quick Years */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-medium text-slate-500">Años rápidos</p>
                {allowAllYears && (
                  <button
                    type="button"
                    onClick={() => {
                      setYearInput('');
                      setError(null);
                    }}
                    className={`text-xs font-medium px-2 py-0.5 rounded transition-colors cursor-pointer ${
                      yearInput.trim() === ''
                        ? 'bg-emerald-50 text-emerald-800 font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos los años
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickYears.map((y) => {
                  const selected = yearInput.trim() !== '' && Number(yearInput) === y;
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        setYearInput(String(y));
                        setError(null);
                      }}
                      className={`px-2.5 py-1 text-xs font-mono-num font-medium rounded-md border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {y}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Month Grid */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-medium text-slate-500">Seleccionar mes</p>
                {allowAllMonths && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMonth('all');
                      setMonthInput('');
                      setError(null);
                    }}
                    className={`text-xs font-medium px-2 py-0.5 rounded transition-colors cursor-pointer ${
                      draftMonth === 'all'
                        ? 'bg-emerald-50 text-emerald-800 font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todos los meses
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MONTH_SHORT_NAMES.map((shortName, idx) => {
                  const active = draftMonth === idx;
                  return (
                    <button
                      key={shortName}
                      type="button"
                      onClick={() => {
                        setDraftMonth(idx);
                        setMonthInput(MONTH_NAMES[idx]);
                        setError(null);
                      }}
                      className={`py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && <p className="text-xs text-red-700">{error}</p>}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setYearInput('');
                  setMonthInput('');
                  setDraftMonth('all');
                  setError(null);
                  if (allowAllYears && allowAllMonths) {
                    onApply('all', 'all');
                    setOpen(false);
                  }
                }}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
              >
                Vaciar periodo
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Aplicar periodo</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
