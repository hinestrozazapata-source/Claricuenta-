import React, { useState } from 'react';
import { Download, Monitor, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setInstallFeedback('Aplicación instalada correctamente.');
        return;
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Instalar app' : 'Instalar en PC o celular'}</span>
      </button>

      {installFeedback && (
        <span className="sr-only" role="status">
          {installFeedback}
        </span>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="pwa-guide-title" className="text-lg font-bold text-slate-900">
                  Instalar ClariCuenta en PC o celular
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Accede desde tu escritorio o pantalla de inicio como aplicación independiente y consulta tus datos sin conexión.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar instrucciones de instalación"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Monitor className="w-4 h-4 text-emerald-700" />
                  <span>En computadora (Windows, Mac o Linux — Chrome / Edge)</span>
                </div>
                <ol className="mt-2 space-y-1.5 text-sm text-slate-600 list-decimal list-inside">
                  <li>Abre ClariCuenta en una pestaña directa de Google Chrome o Microsoft Edge.</li>
                  <li>Haz clic en el ícono de <strong>Instalar</strong> en el extremo derecho de la barra de direcciones (o en Menú → <strong>Instalar ClariCuenta</strong>).</li>
                  <li>Confirma en <strong>Instalar</strong> para crear el acceso directo en tu escritorio.</li>
                </ol>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Smartphone className="w-4 h-4 text-emerald-700" />
                  <span>{isIOS ? 'En iPhone / iPad (Safari — detectado)' : 'En celular (Android o iPhone)'}</span>
                </div>
                <div className="mt-2 space-y-2 text-sm text-slate-600">
                  <p>
                    <strong className="text-slate-800">Android (Chrome):</strong> Toca el menú de tres puntos (⋮) arriba a la derecha y selecciona <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.
                  </p>
                  <p>
                    <strong className="text-slate-800">iPhone / iPad (Safari):</strong> Toca el botón <strong>Compartir</strong> en la barra inferior y luego elige <strong>Agregar a inicio</strong>.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              {isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) setShowGuide(false);
                  }}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                >
                  Instalar ahora
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Modo sin conexión — Usando datos almacenados localmente</span>
    </div>
  );
};
