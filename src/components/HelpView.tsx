import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Database,
  HelpCircle,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { ActiveSection, AuditProfile, ExpenseRecord } from '../types/audit';

interface HelpViewProps {
  profile: AuditProfile;
  expenses: ExpenseRecord[];
  hasExportedReport: boolean;
  onNavigate: (section: ActiveSection) => void;
  onLoadSampleData: () => Promise<void>;
  isSeedingDemo: boolean;
}

const FAQ_ITEMS = [
  {
    q: '¿Cómo demuestro gastos extraordinarios de cuota alimentaria (50/50 o proporcional)?',
    a: 'Al escanear o registrar la factura (por ejemplo, matrícula, útiles, uniformes o medicamentos no cubiertos por EPS), selecciona el alcance «Extraordinario compartido» e indica el porcentaje pactado en tu acta de conciliación (por defecto 50%). La plataforma calcula automáticamente el valor por reembolsar y lo separa en el informe PDF y Excel.',
  },
  {
    q: '¿Por qué debo fotografiar los recibos térmicos apenas realizo la compra?',
    a: 'El papel térmico de supermercados, droguerías y datáfonos se borra en pocas semanas por el calor y la luz. Capturar la foto al instante en ClariCuenta guarda la imagen en tu bóveda local, extrae los valores y genera una huella criptográfica SHA-256 que preserva el soporte intacto para futuras revisiones o audiencias.',
  },
  {
    q: '¿Sirve para facturas electrónicas en PDF (como las de la DIAN) y transferencias Nequi/PSE?',
    a: 'Sí. El escáner admite tanto fotografías (JPG, PNG, WEBP) como archivos PDF de facturas electrónicas y capturas de pantalla de transferencias bancarias (Nequi, Daviplata, PSE o Bancolombia). El sistema detecta el tipo de soporte, comercio, fecha, monto y referencia automáticamente.',
  },
  {
    q: '¿Qué diferencia hay entre guardar en modo local y conectarme con Google?',
    a: 'Puedes usar la plataforma inmediatamente sin iniciar sesión (tus registros se almacenan en el navegador). Si inicias sesión con Google, tu perfil y tu libro de movimientos se sincronizan en Firebase Firestore de forma privada para acceder desde tu PC y celular sin perder datos al cambiar de dispositivo.',
  },
  {
    q: '¿Por qué no puedo modificar el monto de un gasto ya marcado como «Reembolsado»?',
    a: 'Por integridad contable y transparencia entre partes, una vez un gasto extraordinario compartido se marca como liquidado/reembolsado, el monto y alcance quedan bloqueados. Si necesitas aclarar algo posterior, siempre puedes agregar observaciones en el campo «Notas de auditoría».',
  },
  {
    q: '¿Cómo entrego el informe mensual o anual en una conciliación o rendición de cuentas?',
    a: 'Ve a «Reportes», selecciona el mes o año requerido y pulsa «Exportar PDF». El documento incluye portada de auditoría, resumen de cobertura documental, desglose por categorías, tabla cronológica con referencias y huellas SHA-256, más un anexo fotográfico con las facturas adjuntas. También puedes entregar el Excel (.xlsx) para verificación numérica.',
  },
  {
    q: '¿Qué hago si el escáner no lee un número borroso de una factura?',
    a: 'Aun si una factura física está arrugada o con baja iluminación, el archivo queda adjunto con su huella SHA-256 y puedes corregir manualmente cualquier campo en el formulario antes de pulsar «Guardar movimiento auditado».',
  },
];

export const HelpView: React.FC<HelpViewProps> = ({
  profile,
  expenses,
  hasExportedReport,
  onNavigate,
  onLoadSampleData,
  isSeedingDemo,
}) => {
  const [query, setQuery] = useState('');
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const filteredFaq = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [query]);

  const backedPct = useMemo(() => {
    if (expenses.length === 0) return 0;
    return Math.round((expenses.filter((e) => e.hasEvidence).length / expenses.length) * 100);
  }, [expenses]);

  const checklist = [
    {
      label: 'Configurar titular, modalidad y cuota mensual en el Panel',
      done: Boolean(profile.holderName.trim() || profile.monthlyQuota > 0),
      action: () => onNavigate('panel'),
      cta: 'Ir al Panel',
    },
    {
      label: 'Escanear o registrar tu primer movimiento con evidencia',
      done: expenses.length > 0,
      action: () => onNavigate('escanear'),
      cta: 'Escanear factura',
    },
    {
      label: 'Alcanzar al menos 80% de cobertura documental con facturas',
      done: expenses.length > 0 && backedPct >= 80,
      action: () => onNavigate('movimientos'),
      cta: `Actual: ${backedPct}%`,
    },
    {
      label: 'Exportar tu primer informe oficial en PDF o Excel',
      done: hasExportedReport,
      action: () => onNavigate('reportes'),
      cta: 'Ir a Reportes',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 mb-1">
            <HelpCircle className="w-4 h-4" />
            <span>Centro de soporte y buenas prácticas</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ayuda adicional y preguntas frecuentes
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Respuestas claras sobre documentación de cuota alimentaria, conservación de evidencias, instalación multi-dispositivo y exportación de informes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('guia')}
          className="text-sm font-medium text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Ver manual completo «Guía» →
        </button>
      </div>

      {/* Live Audit Readiness Checklist + Sample Data Utility */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Lista de preparación para tu auditoría
          </h2>
          <div className="divide-y divide-slate-100">
            {checklist.map((item, idx) => (
              <div key={idx} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm">
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                  )}
                  <span className={item.done ? 'text-slate-600 line-through' : 'text-slate-900'}>
                    {item.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={item.action}
                  className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {item.cta}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              Práctica guiada con datos de ejemplo
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Si quieres probar los gráficos interactivos, el cálculo 50/50 de gastos extraordinarios y los reportes PDF/Excel antes de subir tus propias facturas, puedes cargar 9 registros realistas de ejemplo.
            </p>
          </div>
          <div>
            <button
              type="button"
              disabled={isSeedingDemo || profile.demoSeeded}
              onClick={onLoadSampleData}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Database className="w-4 h-4 text-emerald-700" />
              <span>
                {profile.demoSeeded
                  ? 'Datos de ejemplo ya cargados'
                  : isSeedingDemo
                    ? 'Cargando datos de ejemplo...'
                    : 'Cargar 9 movimientos de ejemplo'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Searchable FAQ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Preguntas frecuentes</h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar en preguntas frecuentes..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {filteredFaq.length === 0 ? (
            <p className="py-6 text-sm text-slate-500 text-center">
              No encontramos resultados para «{query}».
            </p>
          ) : (
            filteredFaq.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.q} className="py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="text-sm font-semibold text-slate-900">{item.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed pr-6">{item.a}</p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
