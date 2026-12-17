import React from 'react';
import { ArrowRight, BookOpen, Download } from 'lucide-react';
import type { ActiveSection } from '../types/audit';

interface GuideViewProps {
  onNavigate: (section: ActiveSection) => void;
}

const MANUAL_CHAPTERS: {
  number: string;
  title: string;
  summary: string;
  steps: string[];
  actionLabel: string;
  target: ActiveSection;
}[] = [
  {
    number: '01.',
    title: 'Instalación en PC y celular (PWA)',
    summary:
      'Convierte ClariCuenta en una aplicación independiente en tu computadora o teléfono para registrar gastos al instante y consultar tus registros incluso sin conexión.',
    steps: [
      'Haz clic en el botón «Instalar app» ubicado en la barra lateral o en la barra superior.',
      'En PC (Chrome o Edge) y Android, confirma la ventana nativa de instalación para agregar el ícono al escritorio o pantalla principal.',
      'En iPhone o iPad (Safari), sigue las instrucciones de la guía emergente: Compartir → Agregar a inicio.',
    ],
    actionLabel: 'Ir al Panel principal',
    target: 'panel',
  },
  {
    number: '02.',
    title: 'Escaneo inteligente de facturas y evidencias',
    summary:
      'Evita que los recibos en papel térmico se borren o se pierdan entre correos y chats. Digitaliza cualquier soporte en el momento en que ocurre el gasto.',
    steps: [
      'Ingresa a «Escanear factura» y elige «Tomar foto» (cámara del celular) o «Subir imagen o PDF» (facturas electrónicas DIAN, capturas de Nequi, Daviplata o PSE).',
      'El sistema lee automáticamente el comercio, fecha, monto total, número de factura, categoría y alcance (cuota ordinaria, gasto extraordinario compartido o personal).',
      'Cada soporte recibe una huella criptográfica SHA-256 única y se guarda en la bóveda local vinculada al movimiento.',
    ],
    actionLabel: 'Abrir Escáner de facturas',
    target: 'escanear',
  },
  {
    number: '03.',
    title: 'Seguimiento detallado de movimientos y cuota alimentaria',
    summary:
      'Controla qué porcentaje corresponde a gastos ordinarios y cuánto debe reembolsar la contraparte en gastos extraordinarios compartidos (matrículas, útiles, salud no cubierta por EPS, uniformes).',
    steps: [
      'En «Movimientos» puedes buscar por comercio, número de factura o filtrar por año, mes, categoría, alcance y estado de evidencia.',
      'Haz clic en cualquier fila para abrir el visor documental con la imagen o PDF original, la huella SHA-256 y las notas de auditoría.',
      'Marca los gastos extraordinarios como «Reembolsado» cuando recibas el pago; una vez liquidados, los montos quedan bloqueados por integridad de auditoría.',
    ],
    actionLabel: 'Ver Movimientos y evidencias',
    target: 'movimientos',
  },
  {
    number: '04.',
    title: 'Botón «Guardar cambios» y respaldo en la nube',
    summary:
      'Mantén el control explícito sobre los parámetros de tu auditoría y sincroniza tus registros entre computadora y celular.',
    steps: [
      'Configura tu nombre, modalidad (Cuota alimentaria, Personal o Mixto), beneficiario, contraparte, cuota mensual pactada y porcentaje de gastos extraordinarios en el Panel.',
      'Cuando exista una modificación pendiente, el botón «Guardar cambios» en la barra superior se activa para confirmar y persistir la configuración.',
      'Inicia sesión con tu cuenta de Google en la barra lateral para sincronizar tus datos de forma privada en Firebase Firestore y acceder desde cualquier dispositivo.',
    ],
    actionLabel: 'Configurar perfil en Panel',
    target: 'panel',
  },
  {
    number: '05.',
    title: 'Diagramas mensuales, anuales y gráficos interactivos',
    summary:
      'Visualiza de un vistazo cómo evoluciona tu inversión mes a mes frente a la cuota pactada y qué porcentaje está respaldado con soporte verificable.',
    steps: [
      'Evolución mensual: barras apiladas por tipo de gasto con línea guía de cuota mensual. Haz clic en un mes para abrir directamente sus movimientos.',
      'Distribución por categoría: gráfico de anillo interactivo. Haz clic en cualquier rubro para filtrar el libro contable.',
      'Comparativa anual y cobertura documental: compara montos respaldados vs sin soporte a través de los años.',
    ],
    actionLabel: 'Explorar gráficos',
    target: 'panel',
  },
  {
    number: '06.',
    title: 'Reportes mensuales, anuales y exportación a PDF o Excel',
    summary:
      'Genera entregables formales listos para rendición de cuentas, conciliaciones familiares, Comisarías de Familia, ICBF o control contable personal.',
    steps: [
      'En «Reportes», selecciona «Reporte mensual», «Reporte anual» o «Histórico completo».',
      'Pulsa «Exportar PDF» para descargar un informe estructurado con resumen ejecutivo, tabla por categoría, relación cronológica y anexo visual con las miniaturas de tus facturas.',
      'Pulsa «Exportar Excel (.xlsx)» para obtener un libro de 4 hojas: Resumen de Auditoría, Detalle de Movimientos, Matriz Mensual y Por Categoría.',
    ],
    actionLabel: 'Ir a Reportes y Exportación',
    target: 'reportes',
  },
  {
    number: '07.',
    title: 'Sección de Ayuda adicional y buenas prácticas',
    summary:
      'Resuelve dudas frecuentes sobre organización probatoria, pérdida de recibos físicos, conciliaciones y uso de datos de ejemplo.',
    steps: [
      'Visita «Ayuda» para consultar la lista de verificación de auditoría en tiempo real y respuestas prácticas sobre documentación financiera.',
    ],
    actionLabel: 'Abrir sección de Ayuda',
    target: 'ayuda',
  },
];

export const GuideView: React.FC<GuideViewProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 mb-1">
            <BookOpen className="w-4 h-4" />
            <span>Manual de funciones en la raíz</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Guía de uso — ClariCuenta
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Manual oficial paso a paso de todas las herramientas de captura, auditoría, reportes interactivos y exportación documental de la plataforma.
          </p>
        </div>

        <a
          href="/Guia.md"
          download="Guia_ClariCuenta.md"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-emerald-700" />
          <span>Descargar Guía (.md)</span>
        </a>
      </div>

      {/* Quick Chapter Index */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <p className="text-xs font-semibold text-slate-500 mb-3">Contenido del manual</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
          {MANUAL_CHAPTERS.map((ch) => (
            <a
              key={ch.number}
              href={`#guia-cap-${ch.number.replace('.', '')}`}
              className="text-slate-700 hover:text-emerald-700 hover:underline py-1 truncate"
            >
              <span className="font-mono-num text-emerald-700 font-semibold mr-1.5">
                {ch.number}
              </span>
              {ch.title}
            </a>
          ))}
        </div>
      </div>

      {/* Chapters */}
      <div className="space-y-5">
        {MANUAL_CHAPTERS.map((ch) => (
          <section
            key={ch.number}
            id={`guia-cap-${ch.number.replace('.', '')}`}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                <span className="font-mono-num text-emerald-700 mr-2">{ch.number}</span>
                {ch.title}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate(ch.target)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{ch.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">{ch.summary}</p>

            <ol className="space-y-2 text-sm text-slate-700 list-decimal list-inside pt-2 border-t border-slate-100">
              {ch.steps.map((step, i) => (
                <li key={i} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
};
