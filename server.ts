import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/pdf',
]);

const ALLOWED_CATEGORIES = [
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

const ALLOWED_SCOPES = [
  'cuota_ordinaria',
  'extraordinario_compartido',
  'personal',
] as const;

const ALLOWED_DOC_TYPES = [
  'factura_electronica',
  'recibo_fisico',
  'comprobante_transferencia',
  'foto_evidencia',
] as const;

let cachedAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

function resolvePort(): number {
  const idx = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
  if (idx !== -1) {
    const parsed = Number(process.argv[idx + 1]);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const eqFlag = process.argv.find((arg) => arg.startsWith('--port='));
  if (eqFlag) {
    const parsed = Number(eqFlag.slice('--port='.length));
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0) return envPort;
  return 3000;
}

function resolveHost(): string {
  const idx = process.argv.findIndex((arg) => arg === '--host');
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('-')) {
    return process.argv[idx + 1];
  }
  const eqFlag = process.argv.find((arg) => arg.startsWith('--host='));
  if (eqFlag) {
    const val = eqFlag.slice('--host='.length).trim();
    if (val) return val;
  }
  return '0.0.0.0';
}

async function startServer() {
  const app = express();
  const PORT = resolvePort();
  const HOST = resolveHost();

  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ClariCuenta API' });
  });

  app.post('/api/scan-receipt', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error:
            'No se encontró la clave GEMINI_API_KEY en el servidor. Verifica la configuración en Ajustes > Secretos.',
        });
      }

      const { data, mimeType, fileName, auditMode, currency } = req.body ?? {};
      if (typeof data !== 'string' || !data.trim()) {
        return res.status(400).json({ error: 'Debes adjuntar una imagen o PDF válido.' });
      }
      if (typeof mimeType !== 'string' || !ALLOWED_MIME_TYPES.has(mimeType)) {
        return res.status(400).json({
          error: 'Formato no soportado. Usa imágenes JPG, PNG, WEBP o facturas en PDF.',
        });
      }

      const cleanBase64 = data.includes(',') ? data.split(',')[1] : data;
      const isPdf = mimeType === 'application/pdf';
      const todayIso = new Date().toISOString().slice(0, 10);

      const mediaBlock = isPdf
        ? {
            type: 'document' as const,
            mime_type: 'application/pdf' as const,
            data: cleanBase64,
          }
        : {
            type: 'image' as const,
            mime_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
            data: cleanBase64,
          };

      const systemInstruction = `Eres un auditor financiero experto en facturas electrónicas (DIAN/Latinoamérica), recibos térmicos de supermercado, droguerías, colegios, clínicas y comprobantes bancarios (Nequi, Daviplata, PSE, Bancolombia).
Tu tarea es extraer datos exactos y clasificar automáticamente el soporte para una auditoría de gastos y cuota alimentaria.
Reglas:
- Si el monto aparece con separadores de miles (ej. 145.900 o $145,900.00), devuelve el número puro sin símbolos (ej. 145900).
- Si la fecha no es legible, usa ${todayIso}. Siempre en formato YYYY-MM-DD.
- Clasifica "category" estrictamente en una de estas opciones: ${ALLOWED_CATEGORIES.join(', ')}.
- Clasifica "scope" según el contexto (${auditMode || 'cuota_alimentaria'}):
  * "extraordinario_compartido" para matrículas, pensiones escolares extraordinarias, uniformes, útiles, medicamentos/salud no cubierta por EPS, mudas de ropa o eventos escolares.
  * "cuota_ordinaria" para alimentación habitual del hogar/menor, transporte diario, vivienda/servicios básicos o cuidados regulares.
  * "personal" si el modo es "personal" o es un gasto claramente individual no familiar.
- Clasifica "documentType" en: factura_electronica, recibo_fisico, comprobante_transferencia o foto_evidencia.
- Resume los productos o conceptos clave en español claro en "description" (máx. 240 caracteres).`;

      const interaction = await getAiClient().interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        input: [
          mediaBlock,
          {
            type: 'text',
            text: `Analiza este soporte financiero (archivo: ${String(fileName || 'soporte')}, moneda esperada: ${String(currency || 'COP')}) y extrae todos los campos estructurados.`,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              merchant: {
                type: 'string',
                description: 'Nombre del comercio, institución educativa, clínica o destinatario.',
              },
              date: {
                type: 'string',
                description: 'Fecha del comprobante en formato YYYY-MM-DD.',
              },
              amount: {
                type: 'number',
                description: 'Monto total pagado como número positivo.',
              },
              category: {
                type: 'string',
                enum: [...ALLOWED_CATEGORIES],
                description: 'Categoría asignada automáticamente.',
              },
              scope: {
                type: 'string',
                enum: [...ALLOWED_SCOPES],
                description: 'Alcance del gasto en la auditoría.',
              },
              documentType: {
                type: 'string',
                enum: [...ALLOWED_DOC_TYPES],
                description: 'Tipo de soporte detectado.',
              },
              invoiceNumber: {
                type: 'string',
                description: 'Número de factura, consecutivo o referencia de transferencia (vacío si no existe).',
              },
              description: {
                type: 'string',
                description: 'Resumen breve de los ítems o concepto del gasto.',
              },
              confidence: {
                type: 'string',
                enum: ['Alta', 'Media', 'Baja'],
                description: 'Nivel de legibilidad y confianza de la lectura.',
              },
              auditReason: {
                type: 'string',
                description: 'Breve explicación de por qué se asignó esa categoría y alcance.',
              },
            },
            required: [
              'merchant',
              'date',
              'amount',
              'category',
              'scope',
              'documentType',
              'invoiceNumber',
              'description',
              'confidence',
              'auditReason',
            ],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'No se pudo leer contenido estructurado de la imagen. Intenta con una foto más nítida.',
        });
      }

      const parsed = JSON.parse(rawText);
      const validDate =
        typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
          ? parsed.date
          : todayIso;

      const safeAmount =
        typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) && parsed.amount > 0
          ? Math.round(parsed.amount * 100) / 100
          : 0;

      const safeCategory = ALLOWED_CATEGORIES.includes(parsed.category)
        ? parsed.category
        : 'Otros';
      const safeScope = ALLOWED_SCOPES.includes(parsed.scope) ? parsed.scope : 'cuota_ordinaria';
      const safeDocType = ALLOWED_DOC_TYPES.includes(parsed.documentType)
        ? parsed.documentType
        : 'foto_evidencia';

      return res.json({
        extracted: {
          merchant: String(parsed.merchant || 'Comercio por verificar').slice(0, 140),
          date: validDate,
          amount: safeAmount,
          category: safeCategory,
          scope: safeScope,
          documentType: safeDocType,
          invoiceNumber: String(parsed.invoiceNumber || '').slice(0, 80),
          description: String(parsed.description || '').slice(0, 500),
          confidence:
            parsed.confidence === 'Alta' || parsed.confidence === 'Media' || parsed.confidence === 'Baja'
              ? parsed.confidence
              : 'Media',
          auditReason: String(parsed.auditReason || '').slice(0, 240),
        },
      });
    } catch (err: unknown) {
      console.error('Error en /api/scan-receipt:', err);
      const message = err instanceof Error ? err.message : 'Error inesperado al analizar la evidencia.';
      const status =
        message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('API_KEY') || message.includes('403')
            ? 403
            : 500;
      return res.status(status).json({
        error:
          status === 429
            ? 'Se superó la cuota temporal de análisis. Intenta nuevamente en unos segundos.'
            : `No se pudo analizar el comprobante: ${message}`,
      });
    }
  });

  app.post('/api/parse-qr', async (req, res) => {
    try {
      const { qrText, auditMode, currency } = req.body ?? {};
      if (typeof qrText !== 'string' || !qrText.trim()) {
        return res.status(400).json({ error: 'No se recibió contenido de código QR.' });
      }

      const rawQr = qrText.trim().slice(0, 4000);
      const todayIso = new Date().toISOString().slice(0, 10);

      // Deterministic extraction for DIAN Colombia, SAT Mexico, SUNAT Peru, and standard key-value QRs
      const kv: Record<string, string> = {};
      const lines = rawQr.split(/[\r\n]+/);
      for (const line of lines) {
        const match = line.match(/^\s*([A-Za-z0-9_.\- ]{2,30})\s*[:=]\s*(.+?)\s*$/);
        if (match) {
          kv[match[1].trim().toLowerCase()] = match[2].trim();
        }
      }

      // Extract URL query params if present
      const urlMatch = rawQr.match(/https?:\/\/[^\s]+/i);
      const verificationUrl = urlMatch ? urlMatch[0] : '';
      if (verificationUrl) {
        try {
          const parsedUrl = new URL(verificationUrl);
          parsedUrl.searchParams.forEach((value, key) => {
            kv[key.toLowerCase()] = value;
          });
        } catch {
          // ignore invalid URL
        }
      }

      const parseNumeric = (val?: string): number => {
        if (!val) return 0;
        const cleaned = val.replace(/[^0-9.,-]/g, '');
        if (!cleaned) return 0;
        // Handle formats like 145000.00 or 145.000,00
        if (cleaned.includes(',') && cleaned.includes('.')) {
          const lastComma = cleaned.lastIndexOf(',');
          const lastDot = cleaned.lastIndexOf('.');
          const normalized =
            lastComma > lastDot
              ? cleaned.replace(/\./g, '').replace(',', '.')
              : cleaned.replace(/,/g, '');
          const n = Number(normalized);
          return Number.isFinite(n) ? n : 0;
        }
        const n = Number(cleaned.replace(',', '.'));
        return Number.isFinite(n) ? n : 0;
      };

      const detNumFac = kv['numfac'] || kv['factura'] || kv['folio'] || kv['invoice'] || '';
      const detFecFac = kv['fecfac'] || kv['fecha'] || kv['date'] || '';
      const detHorFac = kv['horfac'] || kv['hora'] || '';
      const detNitFac = kv['nitfac'] || kv['nit'] || kv['re'] || kv['ruc'] || '';
      const detDocAdq = kv['docadq'] || kv['adquiriente'] || kv['rr'] || '';
      const detValFac = parseNumeric(kv['valfac'] || kv['subtotal']);
      const detValIva = parseNumeric(kv['valiva'] || kv['iva']);
      const detValOtroIm = parseNumeric(kv['valotroim'] || kv['otroimp'] || kv['inc']);
      const detValTolFac = parseNumeric(
        kv['valtolfac'] || kv['total'] || kv['tt'] || kv['monto']
      );
      const detCufe =
        kv['cufe'] || kv['cude'] || kv['documentkey'] || kv['id'] || '';

      const fallbackDate = /^\d{4}-\d{2}-\d{2}/.test(detFecFac)
        ? detFecFac.slice(0, 10)
        : todayIso;

      // If Gemini API key is available, enrich classification, merchant naming, and full specs
      if (process.env.GEMINI_API_KEY) {
        const systemInstruction = `Eres un auditor experto en códigos QR de facturas electrónicas (especialmente DIAN Colombia con NumFac, FecFac, HorFac, NitFac, DocAdq, ValFac, ValIva, ValOtroIm, ValTolFac, CUFE/CUDE, así como SAT México, SUNAT Perú y recibos comerciales).
Analiza el texto crudo del QR y los parámetros pre-extraídos y devuelve TODAS las especificaciones claras en español para mostrarlas en una plataforma de auditoría financiera.
Reglas:
- Conserva exactamente los valores numéricos y códigos del QR sin inventar montos falsos. Si un valor no existe en el QR, usa 0 para números o "" para texto.
- Clasifica "category" estrictamente en: ${ALLOWED_CATEGORIES.join(', ')}.
- Clasifica "scope" según la modalidad (${auditMode || 'cuota_alimentaria'}) en: cuota_ordinaria, extraordinario_compartido o personal.
- En "specifications", entrega una lista completa y ordenada de pares { label, value } con cada especificación encontrada en el QR (ej. Número de factura, Fecha, Hora, NIT Emisor, Documento adquiriente, Subtotal, IVA, Otros impuestos, Total factura, CUFE/CUDE, Entidad verificadora).`;

        const interaction = await getAiClient().interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: systemInstruction,
          input: `Contenido crudo del código QR:\n${rawQr}\n\nParámetros pre-detectados:\n${JSON.stringify({
            numFac: detNumFac,
            fecFac: detFecFac,
            horFac: detHorFac,
            nitFac: detNitFac,
            docAdq: detDocAdq,
            valFac: detValFac,
            valIva: detValIva,
            valOtroIm: detValOtroIm,
            valTolFac: detValTolFac,
            cufe: detCufe,
            verificationUrl,
            currency: currency || 'COP',
          })}`,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                merchant: { type: 'string' },
                date: { type: 'string' },
                time: { type: 'string' },
                invoiceNumber: { type: 'string' },
                issuerTaxId: { type: 'string' },
                buyerId: { type: 'string' },
                subtotal: { type: 'number' },
                taxIva: { type: 'number' },
                otherTaxes: { type: 'number' },
                amount: { type: 'number' },
                cufe: { type: 'string' },
                verificationUrl: { type: 'string' },
                category: { type: 'string', enum: [...ALLOWED_CATEGORIES] },
                scope: { type: 'string', enum: [...ALLOWED_SCOPES] },
                description: { type: 'string' },
                auditReason: { type: 'string' },
                specifications: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      value: { type: 'string' },
                    },
                    required: ['label', 'value'],
                  },
                },
              },
              required: [
                'merchant',
                'date',
                'time',
                'invoiceNumber',
                'issuerTaxId',
                'buyerId',
                'subtotal',
                'taxIva',
                'otherTaxes',
                'amount',
                'cufe',
                'verificationUrl',
                'category',
                'scope',
                'description',
                'auditReason',
                'specifications',
              ],
            },
          },
          store: false,
        });

        const rawJson = interaction.output_text?.trim();
        if (rawJson) {
          const p = JSON.parse(rawJson);
          const safeDate =
            typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date)
              ? p.date
              : fallbackDate;
          const totalNum =
            typeof p.amount === 'number' && p.amount > 0
              ? p.amount
              : detValTolFac || detValFac;
          const specs = Array.isArray(p.specifications)
            ? p.specifications
                .filter(
                  (s: unknown): s is { label: string; value: string } =>
                    Boolean(s && typeof (s as { label?: unknown }).label === 'string' && typeof (s as { value?: unknown }).value === 'string' && (s as { value: string }).value.trim())
                )
                .slice(0, 16)
            : [];

          return res.json({
            qrInvoice: {
              merchant: String(p.merchant || (detNitFac ? `Factura Electrónica NIT ${detNitFac}` : 'Factura Electrónica QR')).slice(0, 140),
              date: safeDate,
              time: String(p.time || detHorFac).slice(0, 32),
              invoiceNumber: String(p.invoiceNumber || detNumFac).slice(0, 80),
              issuerTaxId: String(p.issuerTaxId || detNitFac).slice(0, 40),
              buyerId: String(p.buyerId || detDocAdq).slice(0, 40),
              subtotal: Number(p.subtotal) || detValFac || 0,
              taxIva: Number(p.taxIva) || detValIva || 0,
              otherTaxes: Number(p.otherTaxes) || detValOtroIm || 0,
              amount: Math.round((Number(totalNum) || 0) * 100) / 100,
              cufe: String(p.cufe || detCufe).slice(0, 128),
              verificationUrl: String(p.verificationUrl || verificationUrl).slice(0, 300),
              category: ALLOWED_CATEGORIES.includes(p.category) ? p.category : 'Otros',
              scope: ALLOWED_SCOPES.includes(p.scope) ? p.scope : 'cuota_ordinaria',
              description: String(p.description || '').slice(0, 500),
              auditReason: String(p.auditReason || '').slice(0, 240),
              specifications: specs,
              rawQr,
            },
          });
        }
      }

      // Deterministic response if key is missing
      const specs: { label: string; value: string }[] = [];
      if (detNumFac) specs.push({ label: 'Número de factura', value: detNumFac });
      if (fallbackDate) specs.push({ label: 'Fecha de emisión', value: fallbackDate });
      if (detHorFac) specs.push({ label: 'Hora de emisión', value: detHorFac });
      if (detNitFac) specs.push({ label: 'NIT Emisor', value: detNitFac });
      if (detDocAdq) specs.push({ label: 'Documento Adquiriente', value: detDocAdq });
      if (detValFac > 0) specs.push({ label: 'Subtotal (ValFac)', value: String(detValFac) });
      if (detValIva > 0) specs.push({ label: 'IVA (ValIva)', value: String(detValIva) });
      if (detValOtroIm > 0) specs.push({ label: 'Otros impuestos', value: String(detValOtroIm) });
      if (detValTolFac > 0) specs.push({ label: 'Total factura', value: String(detValTolFac) });
      if (detCufe) specs.push({ label: 'CUFE / Código único', value: detCufe });

      return res.json({
        qrInvoice: {
          merchant: detNitFac ? `Factura Electrónica NIT ${detNitFac}` : 'Factura Electrónica QR',
          date: fallbackDate,
          time: detHorFac,
          invoiceNumber: detNumFac,
          issuerTaxId: detNitFac,
          buyerId: detDocAdq,
          subtotal: detValFac,
          taxIva: detValIva,
          otherTaxes: detValOtroIm,
          amount: detValTolFac || detValFac,
          cufe: detCufe,
          verificationUrl,
          category: 'Otros',
          scope: auditMode === 'personal' ? 'personal' : 'cuota_ordinaria',
          description: specs.map((s) => `${s.label}: ${s.value}`).join(' · ').slice(0, 500),
          auditReason: 'Especificaciones extraídas directamente del código QR de la factura electrónica.',
          specifications: specs,
          rawQr,
        },
      });
    } catch (err: unknown) {
      console.error('Error en /api/parse-qr:', err);
      const message = err instanceof Error ? err.message : 'Error al interpretar el código QR.';
      return res.status(500).json({ error: `No se pudo interpretar el QR: ${message}` });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');
  const httpServer = http.createServer(app);
  let viteServer: { close: () => Promise<void> } | null = null;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.on('error', (err) => {
    console.error('HTTP server error:', err);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`ClariCuenta server running on http://${HOST}:${PORT}`);
  });

  const shutdown = async () => {
    try {
      if (viteServer) {
        await viteServer.close();
      }
    } catch {
      // ignore close error
    }
    httpServer.close(() => process.exit(0));
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection in server:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start ClariCuenta server:', err);
  process.exit(1);
});
