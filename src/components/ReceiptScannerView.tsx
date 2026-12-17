import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  QrCode,
  ScanLine,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  type AuditProfile,
  DOC_TYPE_LABELS,
  type DocumentType,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseScope,
  FIELD_LIMITS,
  formatCurrency,
  type ParsedQrInvoiceResult,
  REIMBURSEMENT_LABELS,
  type ReimbursementStatus,
  type ScannedReceiptResult,
  SCOPE_LABELS,
} from '../types/audit';
import {
  computeSha256Hex,
  computeTextSha256Hex,
  generateQrCertificateImage,
  processReceiptPhotoWithBgRemoval,
  saveEvidenceToVault,
} from '../lib/evidenceStore';

interface ReceiptScannerViewProps {
  profile: AuditProfile;
  onSaveExpense: (
    expense: Omit<ExpenseRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onNavigateToLedger: () => void;
}

export const ReceiptScannerView: React.FC<ReceiptScannerViewProps> = ({
  profile,
  onSaveExpense,
  onNavigateToLedger,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Alimentación');
  const [scope, setScope] = useState<ExpenseScope>(
    profile.auditMode === 'personal' ? 'personal' : 'cuota_ordinaria'
  );
  const [documentType, setDocumentType] = useState<DocumentType>('sin_soporte');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [description, setDescription] = useState('');
  const [splitPercent, setSplitPercent] = useState(String(profile.sharedSplitPercent || 50));
  const [reimbursementStatus, setReimbursementStatus] =
    useState<ReimbursementStatus>('no_aplica');
  const [notes, setNotes] = useState('');
  const [aiClassified, setAiClassified] = useState(false);

  const [evidenceId, setEvidenceId] = useState('');
  const [evidenceName, setEvidenceName] = useState('');
  const [evidenceHash, setEvidenceHash] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState('');
  const [previewMime, setPreviewMime] = useState('');
  const [bgRemoved, setBgRemoved] = useState(false);
  const [showOriginalPhoto, setShowOriginalPhoto] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [scanSummary, setScanSummary] = useState<ScannedReceiptResult | null>(null);
  const [qrDetails, setQrDetails] = useState<ParsedQrInvoiceResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Live QR Camera modal state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualQrText, setManualQrText] = useState('');

  const stopQrCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopQrCamera();
  }, []);

  const resetForm = () => {
    setDate(today);
    setMerchant('');
    setAmount('');
    setCategory('Alimentación');
    setScope(profile.auditMode === 'personal' ? 'personal' : 'cuota_ordinaria');
    setDocumentType('sin_soporte');
    setInvoiceNumber('');
    setDescription('');
    setSplitPercent(String(profile.sharedSplitPercent || 50));
    setReimbursementStatus('no_aplica');
    setNotes('');
    setAiClassified(false);
    setEvidenceId('');
    setEvidenceName('');
    setEvidenceHash('');
    setPreviewDataUrl('');
    setOriginalPreviewUrl('');
    setPreviewMime('');
    setBgRemoved(false);
    setShowOriginalPhoto(false);
    setScanSummary(null);
    setQrDetails(null);
    setErrorMessage(null);
  };

  const applyQrPayload = async (qrText: string, keepExistingEvidence = false) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsScanning(true);

    try {
      const response = await fetch('/api/parse-qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrText,
          auditMode: profile.auditMode,
          currency: profile.currency,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'No se pudo leer las especificaciones del código QR.');
      }

      const qr = payload.qrInvoice as ParsedQrInvoiceResult;
      setQrDetails(qr);
      setMerchant(qr.merchant);
      setDate(qr.date);
      if (qr.amount > 0) setAmount(String(qr.amount));
      setCategory(qr.category);
      setScope(qr.scope);
      setDocumentType('factura_electronica');
      if (qr.invoiceNumber) setInvoiceNumber(qr.invoiceNumber);

      // Build rich specification summary for description & notes
      const specLine = qr.specifications
        .slice(0, 6)
        .map((s) => `${s.label}: ${s.value}`)
        .join(' · ');
      setDescription((qr.description || specLine).slice(0, FIELD_LIMITS.description));

      const noteParts: string[] = [];
      if (qr.issuerTaxId) noteParts.push(`NIT Emisor: ${qr.issuerTaxId}`);
      if (qr.subtotal > 0) noteParts.push(`Subtotal: ${formatCurrency(qr.subtotal, profile.currency)}`);
      if (qr.taxIva > 0) noteParts.push(`IVA: ${formatCurrency(qr.taxIva, profile.currency)}`);
      if (qr.otherTaxes > 0) noteParts.push(`Otros imp.: ${formatCurrency(qr.otherTaxes, profile.currency)}`);
      if (qr.cufe) noteParts.push(`CUFE: ${qr.cufe}`);
      if (qr.verificationUrl) noteParts.push(`Verificación: ${qr.verificationUrl}`);
      setNotes(noteParts.join(' | ').slice(0, FIELD_LIMITS.notes));
      setAiClassified(true);

      if (qr.scope === 'extraordinario_compartido') {
        setSplitPercent(String(profile.sharedSplitPercent || 50));
        setReimbursementStatus('pendiente');
      } else {
        setReimbursementStatus('no_aplica');
      }

      if (!keepExistingEvidence) {
        const hash = await computeTextSha256Hex(qrText);
        const certDataUrl = generateQrCertificateImage(qr, hash, profile.currency);
        const newEvidenceId = `qr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const certName = `qr_factura_${qr.invoiceNumber || qr.date}.png`.replace(/[^a-zA-Z0-9_.-]/g, '_');

        if (certDataUrl) {
          await saveEvidenceToVault({
            id: newEvidenceId,
            fileName: certName,
            mimeType: 'image/png',
            dataUrl: certDataUrl,
            hash,
            sizeBytes: Math.round((certDataUrl.length * 3) / 4),
            createdAt: new Date().toISOString(),
          });
          setEvidenceId(newEvidenceId);
          setEvidenceName(certName.slice(0, FIELD_LIMITS.evidenceName));
          setEvidenceHash(hash.slice(0, FIELD_LIMITS.evidenceHash));
          setPreviewDataUrl(certDataUrl);
          setOriginalPreviewUrl('');
          setPreviewMime('image/png');
          setBgRemoved(false);
          setShowOriginalPhoto(false);
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo interpretar el código QR de la factura.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const startQrCamera = async () => {
    setQrModalOpen(true);
    setCameraError(null);
    setManualQrText('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Tu navegador no permite acceso directo a la cámara en esta vista. Puedes pegar el contenido/enlace del QR abajo o subir una foto de la factura.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = qrCanvasRef.current;
        if (!video || !canvas || !streamRef.current) return;

        if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, canvas.width, canvas.height, {
              inversionAttempts: 'dontInvert',
            });
            if (decoded?.data) {
              stopQrCamera();
              setQrModalOpen(false);
              void applyQrPayload(decoded.data.trim(), false);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setCameraError(
        'No se pudo abrir la cámara (verifica los permisos del navegador o si tu PC no tiene webcam). Puedes pegar el texto/URL del QR abajo o subir una imagen.'
      );
    }
  };

  const processFile = async (file: File) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setScanSummary(null);
    setQrDetails(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setErrorMessage('Formato no compatible. Sube una imagen JPG, PNG, WEBP o un documento PDF.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMessage('El archivo supera el límite de 15 MB. Comprime o toma una foto más liviana.');
      return;
    }

    setIsScanning(true);
    try {
      const buffer = await file.arrayBuffer();
      const hash = await computeSha256Hex(buffer);

      // Automatically remove background on uploaded/captured photos + detect any embedded QR
      const processed = await processReceiptPhotoWithBgRemoval(file);
      const newEvidenceId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      await saveEvidenceToVault({
        id: newEvidenceId,
        fileName: file.name,
        mimeType: processed.mimeType,
        dataUrl: processed.cleanedDataUrl,
        hash,
        sizeBytes: processed.sizeBytes,
        createdAt: new Date().toISOString(),
      });

      setEvidenceId(newEvidenceId);
      setEvidenceName(file.name.slice(0, FIELD_LIMITS.evidenceName));
      setEvidenceHash(hash.slice(0, FIELD_LIMITS.evidenceHash));
      setPreviewDataUrl(processed.cleanedDataUrl);
      setOriginalPreviewUrl(processed.originalDataUrl);
      setPreviewMime(processed.mimeType);
      setBgRemoved(processed.backgroundRemoved);
      setShowOriginalPhoto(false);
      setDocumentType(
        processed.mimeType === 'application/pdf' ? 'factura_electronica' : 'foto_evidencia'
      );

      // If an embedded QR code was found inside the uploaded receipt photo, extract full QR specs too!
      if (processed.detectedQrText) {
        await applyQrPayload(processed.detectedQrText, true);
        return;
      }

      const response = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: processed.cleanedDataUrl,
          mimeType: processed.mimeType,
          fileName: file.name,
          auditMode: profile.auditMode,
          currency: profile.currency,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'No se pudo completar el escaneo automático.');
      }

      const extracted = payload.extracted as ScannedReceiptResult;
      setScanSummary(extracted);
      setMerchant(extracted.merchant);
      setDate(extracted.date);
      if (extracted.amount > 0) {
        setAmount(String(extracted.amount));
      }
      setCategory(extracted.category);
      setScope(extracted.scope);
      setDocumentType(extracted.documentType);
      setInvoiceNumber(extracted.invoiceNumber);
      setDescription(extracted.description);
      setAiClassified(true);

      if (extracted.scope === 'extraordinario_compartido') {
        setSplitPercent(String(profile.sharedSplitPercent || 50));
        setReimbursementStatus('pendiente');
      } else {
        setReimbursementStatus('no_aplica');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al procesar el archivo.';
      setErrorMessage(
        `${msg} Tu evidencia quedó adjunta con huella SHA-256; puedes completar los campos manualmente.`
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = '';
  };

  const handleScopeChange = (nextScope: ExpenseScope) => {
    setScope(nextScope);
    if (nextScope === 'extraordinario_compartido') {
      if (reimbursementStatus === 'no_aplica') setReimbursementStatus('pendiente');
      if (!Number(splitPercent)) setSplitPercent(String(profile.sharedSplitPercent || 50));
    } else {
      setReimbursementStatus('no_aplica');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsedAmount = Number(amount);
    if (!merchant.trim()) {
      setErrorMessage('Ingresa el nombre del comercio, colegio, clínica o beneficiario del pago.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Ingresa un monto válido mayor a cero.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveExpense({
        date,
        merchant: merchant.trim().slice(0, FIELD_LIMITS.merchant),
        description: description.trim().slice(0, FIELD_LIMITS.description),
        amount: parsedAmount,
        category,
        scope,
        documentType: evidenceId ? documentType : documentType === 'sin_soporte' ? 'sin_soporte' : documentType,
        invoiceNumber: invoiceNumber.trim().slice(0, FIELD_LIMITS.invoiceNumber),
        hasEvidence: Boolean(evidenceId || documentType !== 'sin_soporte'),
        evidenceId,
        evidenceName,
        evidenceHash,
        splitPercent:
          scope === 'extraordinario_compartido'
            ? Math.min(100, Math.max(0, Number(splitPercent) || 0))
            : 0,
        reimbursementStatus:
          scope === 'extraordinario_compartido' ? reimbursementStatus : 'no_aplica',
        notes: notes.trim().slice(0, FIELD_LIMITS.notes),
        aiClassified,
      });
      setSuccessMessage('Movimiento y soporte registrados en tu libro de auditoría.');
      resetForm();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo guardar el movimiento.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const numericAmount = Number(amount) || 0;
  const numericSplit = scope === 'extraordinario_compartido' ? Number(splitPercent) || 0 : 0;
  const reimbursablePreview = Math.round((numericAmount * numericSplit) / 100);
  const activeImageSrc = showOriginalPhoto && originalPreviewUrl ? originalPreviewUrl : previewDataUrl;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Escanear factura, código QR o evidencia
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Escanea el código QR de facturas electrónicas para reflejar cada especificación, o sube fotos y PDFs con eliminación automática de fondo.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateToLedger}
          className="text-sm font-medium text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Ver todos los movimientos →
        </button>
      </div>

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={onNavigateToLedger}
            className="text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap cursor-pointer"
          >
            Ir al historial
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-900"
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Capture (QR + Camera + Upload with Auto Background Removal) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Captura por QR, foto o archivo
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Al subir fotos de recibos se borra el fondo automáticamente. Si la factura tiene código QR, también puedes escanearlo directo con la cámara.
            </p>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) void processFile(dropped);
            }}
            className="border border-dashed border-slate-300 rounded-xl p-5 text-center bg-slate-50/70 hover:bg-slate-50 transition-colors"
          >
            {isScanning ? (
              <div className="py-8 flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 text-emerald-700 animate-spin" />
                <p className="text-sm font-medium text-slate-900">
                  Procesando evidencia y extrayendo especificaciones...
                </p>
                <p className="text-xs text-slate-500">
                  Limpiando fondo de imagen, detectando QR y clasificando campos de auditoría.
                </p>
              </div>
            ) : previewDataUrl ? (
              <div className="space-y-3">
                {previewMime === 'application/pdf' ? (
                  <div className="py-6 flex flex-col items-center gap-2">
                    <FileText className="w-10 h-10 text-emerald-700" />
                    <p className="text-sm font-medium text-slate-900 break-all">{evidenceName}</p>
                    <p className="text-xs text-slate-500">Documento PDF almacenado en bóveda local</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div
                      className={`rounded-lg border border-slate-200 p-2 flex items-center justify-center overflow-hidden ${
                        bgRemoved && !showOriginalPhoto
                          ? 'bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:14px_14px]'
                          : 'bg-white'
                      }`}
                    >
                      <img
                        src={activeImageSrc}
                        alt={`Vista previa de ${evidenceName}`}
                        className="max-h-64 mx-auto object-contain"
                      />
                    </div>

                    {bgRemoved && originalPreviewUrl && (
                      <div className="flex items-center justify-between text-xs px-1">
                        <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Fondo eliminado automáticamente</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowOriginalPhoto((prev) => !prev)}
                          className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
                        >
                          {showOriginalPhoto ? 'Ver sin fondo' : 'Ver original'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="text-xs text-slate-600 space-y-1 text-left pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Evidencia vinculada e íntegra</span>
                  </div>
                  <p className="font-mono-num text-[11px] text-slate-500 truncate">
                    SHA-256: {evidenceHash}
                  </p>
                </div>
              </div>
            ) : (
              <div className="py-5 space-y-2.5">
                <ScanLine className="w-9 h-9 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-800">
                  Escanea el QR de la factura o arrastra tu foto / PDF
                </p>
                <p className="text-xs text-slate-500">
                  Compatible con QR DIAN, facturas electrónicas, recibos térmicos y comprobantes bancarios.
                </p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={isScanning}
                onClick={startQrCamera}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Escanear QR</span>
              </button>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4 text-emerald-700" />
                <span>Tomar foto</span>
              </button>
              <button
                type="button"
                disabled={isScanning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4 text-emerald-700" />
                <span>Subir imagen o PDF</span>
              </button>
            </div>
          </div>

          {/* QR Full Specifications Card */}
          {qrDetails && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Especificaciones reflejadas del código QR
                </h3>
                {qrDetails.verificationUrl && (
                  <a
                    href={qrDetails.verificationUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    <span>Verificar DIAN</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/50 text-xs">
                {qrDetails.specifications.map((spec, idx) => (
                  <div key={`${spec.label}-${idx}`} className="px-3 py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 font-medium shrink-0">{spec.label}</dt>
                    <dd className="font-mono-num text-slate-900 text-right break-all">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>

              {qrDetails.auditReason && (
                <p className="text-xs text-slate-600 leading-relaxed">{qrDetails.auditReason}</p>
              )}
            </div>
          )}

          {scanSummary && !qrDetails && (
            <div className="pt-4 border-t border-slate-200 space-y-1.5 text-xs text-slate-600">
              <div className="flex items-center justify-between text-slate-900 font-medium">
                <span>Resultado de clasificación automática</span>
                <span>Confianza: {scanSummary.confidence}</span>
              </div>
              <p className="leading-relaxed">{scanSummary.auditReason}</p>
            </div>
          )}
        </div>

        {/* Right Column: Structured Audit Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                2. Verificación y clasificación del movimiento
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Revisa las especificaciones extraídas del QR o factura antes de registrarlas en tu libro de auditoría.
              </p>
            </div>
            {aiClassified && (
              <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                {qrDetails ? 'Leído desde QR' : 'Clasificado automáticamente'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="merchant" className="block text-xs font-medium text-slate-700 mb-1.5">
                Comercio, colegio, clínica o proveedor *
              </label>
              <input
                id="merchant"
                type="text"
                required
                maxLength={FIELD_LIMITS.merchant}
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="Ej. Colegio San Mateo, Droguería Cruz Verde, Éxito..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label htmlFor="amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                Monto total ({profile.currency}) *
              </label>
              <input
                id="amount"
                type="number"
                required
                min="1"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="145000"
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label htmlFor="date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Fecha del soporte *
              </label>
              <input
                id="date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div>
              <label htmlFor="category" className="block text-xs font-medium text-slate-700 mb-1.5">
                Categoría financiera
              </label>
              <select
                id="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="scope" className="block text-xs font-medium text-slate-700 mb-1.5">
                Alcance en la auditoría
              </label>
              <select
                id="scope"
                value={scope}
                onChange={(e) => handleScopeChange(e.target.value as ExpenseScope)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {(Object.keys(SCOPE_LABELS) as ExpenseScope[]).map((key) => (
                  <option key={key} value={key}>
                    {SCOPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="docType" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tipo de soporte
              </label>
              <select
                id="docType"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              >
                {(Object.keys(DOC_TYPE_LABELS) as DocumentType[]).map((key) => (
                  <option key={key} value={key}>
                    {DOC_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="invoiceNumber" className="block text-xs font-medium text-slate-700 mb-1.5">
                Número de factura / referencia
              </label>
              <input
                id="invoiceNumber"
                type="text"
                maxLength={FIELD_LIMITS.invoiceNumber}
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Ej. FE-2026-0142 o PSE-88392"
                className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            {scope === 'extraordinario_compartido' && (
              <>
                <div>
                  <label htmlFor="splitPercent" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Porcentaje a cargo de contraparte (%)
                  </label>
                  <input
                    id="splitPercent"
                    type="number"
                    min="0"
                    max="100"
                    value={splitPercent}
                    onChange={(e) => setSplitPercent(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                  {reimbursablePreview > 0 && (
                    <p className="mt-1 text-xs text-emerald-700 font-mono-num">
                      Reembolso estimado: {formatCurrency(reimbursablePreview, profile.currency)}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="reimbStatus" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Estado del reembolso
                  </label>
                  <select
                    id="reimbStatus"
                    value={reimbursementStatus}
                    onChange={(e) =>
                      setReimbursementStatus(e.target.value as ReimbursementStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  >
                    <option value="pendiente">{REIMBURSEMENT_LABELS.pendiente}</option>
                    <option value="reembolsado">{REIMBURSEMENT_LABELS.reembolsado}</option>
                  </select>
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label htmlFor="description" className="block text-xs font-medium text-slate-700 mb-1.5">
                Detalle de ítems o especificaciones
              </label>
              <textarea
                id="description"
                rows={2}
                maxLength={FIELD_LIMITS.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Resumen de lo comprado, impuestos o especificaciones de la factura..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Notas de auditoría y referencias (CUFE / NIT / impuestos)
              </label>
              <input
                id="notes"
                type="text"
                maxLength={FIELD_LIMITS.notes}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. NIT, subtotal, IVA, CUFE o anotación de conciliación..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Limpiar formulario
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Guardar movimiento auditado</span>
            </button>
          </div>
        </form>
      </div>

      {/* Live QR Scanner Modal */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-scanner-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-emerald-700" />
                <h3 id="qr-scanner-title" className="text-base font-bold text-slate-900">
                  Escanear código QR de factura
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopQrCamera();
                  setQrModalOpen(false);
                }}
                aria-label="Cerrar escáner QR"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Camera Viewport */}
              <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                <canvas ref={qrCanvasRef} className="hidden" />

                {cameraActive ? (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-48 h-48 border-2 border-emerald-400 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-300 space-y-2">
                    <QrCode className="w-8 h-8 text-slate-400 mx-auto" />
                    <p>{cameraError || 'Iniciando cámara para lectura de QR...'}</p>
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500 text-center">
                Apunta al código QR impreso o digital de la factura electrónica. Se detectará automáticamente.
              </p>

              {/* Manual / Paste QR Fallback */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  ¿Escaneaste el QR desde otro lector o tienes el texto/enlace DIAN? Pégalo aquí:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualQrText}
                    onChange={(e) => setManualQrText(e.target.value)}
                    placeholder="NumFac=FE123 FecFac=2026-05-14 NitFac=... ValTolFac=..."
                    className="flex-1 px-3 py-2 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    disabled={!manualQrText.trim()}
                    onClick={() => {
                      const text = manualQrText.trim();
                      stopQrCamera();
                      setQrModalOpen(false);
                      void applyQrPayload(text, false);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Procesar QR
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
