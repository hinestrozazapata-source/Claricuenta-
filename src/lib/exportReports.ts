import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AUDIT_MODE_LABELS,
  type AuditProfile,
  DOC_TYPE_LABELS,
  EXPENSE_CATEGORIES,
  type ExpenseRecord,
  formatCurrency,
  getReimbursableAmount,
  MONTH_NAMES,
  REIMBURSEMENT_LABELS,
  SCOPE_LABELS,
} from '../types/audit';
import { getAllEvidencesFromVault } from './evidenceStore';

export interface ReportVisibilityConfig {
  showProfileHeader: boolean;
  showSummary: boolean;
  showCategories: boolean;
  showAnnualMatrix: boolean;
  showMovementsTable: boolean;
  showReimbursementInfo: boolean;
  showEvidenceDetails: boolean;
  includeEvidenceAppendix: boolean;
}

export const DEFAULT_REPORT_VISIBILITY: ReportVisibilityConfig = {
  showProfileHeader: true,
  showSummary: true,
  showCategories: true,
  showAnnualMatrix: true,
  showMovementsTable: true,
  showReimbursementInfo: true,
  showEvidenceDetails: true,
  includeEvidenceAppendix: true,
};

export interface ExportOptions {
  periodLabel: string;
  fileSlug: string;
  profile: AuditProfile;
  expenses: ExpenseRecord[];
  yearForMatrix: number;
  visibility?: ReportVisibilityConfig;
}

export async function exportAuditToPDF(options: ExportOptions): Promise<void> {
  const { periodLabel, fileSlug, profile, expenses, yearForMatrix } = options;
  const vis: ReportVisibilityConfig = {
    ...DEFAULT_REPORT_VISIBILITY,
    ...(options.visibility || {}),
  };
  const sorted = [...expenses].sort((a, b) => a.date.localeCompare(b.date));
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const totalAmount = sorted.reduce((acc, e) => acc + e.amount, 0);
  const backedAmount = sorted.filter((e) => e.hasEvidence).reduce((acc, e) => acc + e.amount, 0);
  const backedCount = sorted.filter((e) => e.hasEvidence).length;
  const coveragePct = sorted.length > 0 ? Math.round((backedCount / sorted.length) * 100) : 0;
  const ordinaryTotal = sorted
    .filter((e) => e.scope === 'cuota_ordinaria')
    .reduce((acc, e) => acc + e.amount, 0);
  const extraordinaryTotal = sorted
    .filter((e) => e.scope === 'extraordinario_compartido')
    .reduce((acc, e) => acc + e.amount, 0);
  const pendingReimbursement = sorted
    .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'pendiente')
    .reduce((acc, e) => acc + getReimbursableAmount(e), 0);
  const reimbursedTotal = sorted
    .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'reembolsado')
    .reduce((acc, e) => acc + getReimbursableAmount(e), 0);

  // Header Banner
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('ClariCuenta — Informe de Auditoria Financiera', 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Periodo auditado: ${periodLabel}`, 14, 21);
  doc.text(
    `Generado: ${new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' })}`,
    14,
    26.5
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  let cursorY = 40;

  if (vis.showProfileHeader) {
    doc.setFont('helvetica', 'bold');
    doc.text('Datos del perfil de auditoria', 14, cursorY);
    doc.setFont('helvetica', 'normal');
    cursorY += 5.5;
    const holder = profile.holderName || 'No especificado';
    const beneficiary = profile.beneficiaryName || 'No especificado';
    const coParent = profile.coParentName || 'No especificado';
    doc.text(`Titular: ${holder}   |   Modalidad: ${AUDIT_MODE_LABELS[profile.auditMode]}`, 14, cursorY);
    cursorY += 5;
    doc.text(
      `Beneficiario: ${beneficiary}   |   Contraparte: ${coParent}   |   Cuota mensual pactada: ${formatCurrency(profile.monthlyQuota, profile.currency)}`,
      14,
      cursorY
    );
    cursorY += 7;
  }

  const getLastTableY = (fallback: number) =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? fallback;

  if (vis.showSummary) {
    const summaryRows: string[][] = [
      [
        'Total gastos registrados',
        formatCurrency(totalAmount, profile.currency),
        `${sorted.length} movimientos en el periodo`,
      ],
    ];
    if (vis.showEvidenceDetails) {
      summaryRows.push([
        'Total respaldado con evidencia',
        formatCurrency(backedAmount, profile.currency),
        `${backedCount} de ${sorted.length} con soporte (${coveragePct}%)`,
      ]);
    }
    summaryRows.push([
      'Cuota ordinaria ejecutada',
      formatCurrency(ordinaryTotal, profile.currency),
      'Gastos regulares del periodo',
    ]);
    if (vis.showReimbursementInfo) {
      summaryRows.push([
        'Gastos extraordinarios compartidos',
        formatCurrency(extraordinaryTotal, profile.currency),
        `Reembolsado: ${formatCurrency(reimbursedTotal, profile.currency)} | Pendiente: ${formatCurrency(pendingReimbursement, profile.currency)}`,
      ]);
    }

    autoTable(doc, {
      startY: cursorY,
      head: [['Indicador de auditoria', 'Valor / Monto', 'Detalle']],
      body: summaryRows,
      theme: 'grid',
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontSize: 9 },
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    });
    cursorY = getLastTableY(cursorY + 35) + 9;
  }

  if (vis.showCategories) {
    const catRows = EXPENSE_CATEGORIES.map((cat) => {
      const items = sorted.filter((e) => e.category === cat);
      const sum = items.reduce((a, b) => a + b.amount, 0);
      const pct = totalAmount > 0 ? ((sum / totalAmount) * 100).toFixed(1) : '0.0';
      return { cat, count: items.length, sum, pct };
    }).filter((r) => r.count > 0);

    if (catRows.length > 0) {
      if (cursorY > 240) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text('Resumen por categoria', 14, cursorY);

      autoTable(doc, {
        startY: cursorY + 3,
        head: [['Categoria', 'Movimientos', 'Participacion', 'Total']],
        body: catRows.map((r) => [
          r.cat,
          String(r.count),
          `${r.pct}%`,
          formatCurrency(r.sum, profile.currency),
        ]),
        theme: 'striped',
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
        styles: { fontSize: 8.5, cellPadding: 2 },
        columnStyles: {
          1: { halign: 'center' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      });
      cursorY = getLastTableY(cursorY + 30) + 9;
    }
  }

  if (vis.showAnnualMatrix) {
    if (cursorY > 210) {
      doc.addPage();
      cursorY = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`Matriz mensual consolidada (${yearForMatrix})`, 14, cursorY);

    const matrixBody = MONTH_NAMES.map((mName, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      const mItems = sorted.filter((e) => e.date.startsWith(`${yearForMatrix}-${mm}`));
      const ord = mItems.filter((e) => e.scope === 'cuota_ordinaria').reduce((a, b) => a + b.amount, 0);
      const ext = mItems
        .filter((e) => e.scope === 'extraordinario_compartido')
        .reduce((a, b) => a + b.amount, 0);
      const per = mItems.filter((e) => e.scope === 'personal').reduce((a, b) => a + b.amount, 0);
      const tot = ord + ext + per;
      return [
        mName,
        formatCurrency(ord, profile.currency),
        formatCurrency(ext, profile.currency),
        formatCurrency(per, profile.currency),
        `${mItems.filter((e) => e.hasEvidence).length}/${mItems.length}`,
        formatCurrency(tot, profile.currency),
      ];
    });

    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Mes', 'Cuota ordinaria', 'Extraordinario', 'Personal', 'Soportes', 'Total']],
      body: matrixBody,
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.8, cellPadding: 1.8 },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'center' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });
    cursorY = getLastTableY(cursorY + 60) + 9;
  }

  if (vis.showMovementsTable) {
    if (cursorY > 235) {
      doc.addPage();
      cursorY = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Detalle cronologico de movimientos', 14, cursorY);

    const headers: string[] = ['Fecha', 'Comercio / Concepto', 'Categoria', 'Alcance'];
    if (vis.showEvidenceDetails) headers.push('Soporte / Ref.');
    if (vis.showReimbursementInfo) headers.push('Reembolso');
    headers.push('Monto');

    const rows = sorted.map((e, idx) => {
      const reimb = getReimbursableAmount(e);
      const refText = e.hasEvidence
        ? `${DOC_TYPE_LABELS[e.documentType]}${e.invoiceNumber ? ` #${e.invoiceNumber}` : ''}${e.evidenceHash ? ` [SHA:${e.evidenceHash.slice(0, 8)}]` : ''}`
        : 'Sin soporte';
      const row: string[] = [
        e.date,
        `${idx + 1}. ${e.merchant}${e.description ? `\n${e.description.slice(0, 75)}` : ''}`,
        e.category,
        SCOPE_LABELS[e.scope],
      ];
      if (vis.showEvidenceDetails) row.push(refText);
      if (vis.showReimbursementInfo) {
        row.push(
          reimb > 0
            ? `${formatCurrency(reimb, profile.currency)} (${REIMBURSEMENT_LABELS[e.reimbursementStatus]})`
            : '-'
        );
      }
      row.push(formatCurrency(e.amount, profile.currency));
      return row;
    });

    const amountColIdx = headers.length - 1;
    autoTable(doc, {
      startY: cursorY + 3,
      head: [headers],
      body: rows,
      theme: 'grid',
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontSize: 7.5 },
      styles: { fontSize: 7.2, cellPadding: 2, overflow: 'linebreak' },
      columnStyles: {
        [amountColIdx]: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  if (vis.includeEvidenceAppendix) {
    const vault = await getAllEvidencesFromVault();
    const imageItems = sorted
      .map((exp, idx) => ({
        index: idx + 1,
        exp,
        evidence: exp.evidenceId ? vault[exp.evidenceId] : null,
      }))
      .filter((entry) => entry.evidence && entry.evidence.mimeType.startsWith('image/'));

    if (imageItems.length > 0) {
      doc.addPage();
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, 210, 20, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('Anexo Documental — Evidencias Fotograficas y Facturas Adjuntas', 14, 12.5);
      doc.setTextColor(15, 23, 42);

      let cardY = 28;
      for (const item of imageItems) {
        if (cardY > 215) {
          doc.addPage();
          cardY = 20;
        }
        doc.setDrawColor(203, 213, 225);
        doc.rect(14, cardY, 182, 66);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.text(
          `Anexo #${item.index} — ${item.exp.merchant} (${item.exp.date})`,
          18,
          cardY + 7
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(
          `Monto: ${formatCurrency(item.exp.amount, profile.currency)} | Categoria: ${item.exp.category} | Ref: ${item.exp.invoiceNumber || 'N/A'}`,
          18,
          cardY + 13
        );
        doc.text(
          `Archivo: ${item.exp.evidenceName || 'evidencia'} | Huella SHA-256: ${item.exp.evidenceHash.slice(0, 24)}...`,
          18,
          cardY + 18.5
        );
        try {
          const format = item.evidence!.mimeType.includes('png') ? 'PNG' : 'JPEG';
          doc.addImage(item.evidence!.dataUrl, format, 18, cardY + 22, 42, 40, undefined, 'FAST');
        } catch {
          doc.text('[Imagen adjunta en boveda local]', 18, cardY + 34);
        }
        cardY += 72;
      }
    }
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `ClariCuenta — Auditoria Financiera Verificable | Pagina ${i} de ${pageCount}`,
      14,
      290
    );
  }

  doc.save(`ClariCuenta_Auditoria_${fileSlug}.pdf`);
}

export function exportAuditToExcel(options: ExportOptions): void {
  const { periodLabel, fileSlug, profile, expenses, yearForMatrix } = options;
  const vis: ReportVisibilityConfig = {
    ...DEFAULT_REPORT_VISIBILITY,
    ...(options.visibility || {}),
  };
  const sorted = [...expenses].sort((a, b) => a.date.localeCompare(b.date));
  const workbook = XLSX.utils.book_new();
  let sheetsAdded = 0;

  const totalAmount = sorted.reduce((a, b) => a + b.amount, 0);
  const backedAmount = sorted.filter((e) => e.hasEvidence).reduce((a, b) => a + b.amount, 0);
  const pendingReimb = sorted
    .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'pendiente')
    .reduce((a, b) => a + getReimbursableAmount(b), 0);
  const doneReimb = sorted
    .filter((e) => e.scope === 'extraordinario_compartido' && e.reimbursementStatus === 'reembolsado')
    .reduce((a, b) => a + getReimbursableAmount(b), 0);

  if (vis.showSummary || vis.showProfileHeader) {
    const summarySheetData: (string | number)[][] = [
      ['INFORME DE AUDITORIA FINANCIERA — CLARICUENTA'],
      ['Periodo', periodLabel],
    ];
    if (vis.showProfileHeader) {
      summarySheetData.push(
        ['Titular', profile.holderName || 'No especificado'],
        ['Modalidad', AUDIT_MODE_LABELS[profile.auditMode]],
        ['Beneficiario', profile.beneficiaryName || 'No especificado'],
        ['Contraparte', profile.coParentName || 'No especificado'],
        ['Moneda', profile.currency],
        ['Cuota mensual pactada', profile.monthlyQuota],
        ['Porcentaje compartido extraordinarios (%)', profile.sharedSplitPercent]
      );
    }
    if (vis.showSummary) {
      summarySheetData.push([], ['INDICADOR', 'VALOR']);
      summarySheetData.push(['Total movimientos', sorted.length], ['Total invertido', totalAmount]);
      if (vis.showEvidenceDetails) {
        summarySheetData.push(
          ['Total respaldado con evidencia', backedAmount],
          ['Movimientos con soporte', sorted.filter((e) => e.hasEvidence).length]
        );
      }
      if (vis.showReimbursementInfo) {
        summarySheetData.push(
          ['Reembolsos extraordinarios pendientes', pendingReimb],
          ['Reembolsos extraordinarios recibidos', doneReimb]
        );
      }
    }
    const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetData);
    wsSummary['!cols'] = [{ wch: 38 }, { wch: 32 }];
    XLSX.utils.book_append_sheet(workbook, wsSummary, 'Resumen Auditoria');
    sheetsAdded++;
  }

  if (vis.showMovementsTable) {
    const detailRows = sorted.map((e, index) => {
      const base: Record<string, string | number> = {
        '#': index + 1,
        Fecha: e.date,
        Comercio: e.merchant,
        Descripcion: e.description,
        Categoria: e.category,
        Alcance: SCOPE_LABELS[e.scope],
        Monto: e.amount,
      };
      if (vis.showReimbursementInfo) {
        base['Porcentaje Compartido (%)'] = e.splitPercent;
        base['Monto Reembolsable'] = getReimbursableAmount(e);
        base['Estado Reembolso'] = REIMBURSEMENT_LABELS[e.reimbursementStatus];
      }
      if (vis.showEvidenceDetails) {
        base['Tiene Soporte'] = e.hasEvidence ? 'Si' : 'No';
        base['Tipo Documento'] = DOC_TYPE_LABELS[e.documentType];
        base['Numero Factura / Ref'] = e.invoiceNumber;
        base['Archivo Evidencia'] = e.evidenceName;
        base['Huella SHA-256'] = e.evidenceHash;
      }
      base['Observaciones'] = e.notes;
      return base;
    });
    const wsDetail = XLSX.utils.json_to_sheet(
      detailRows.length > 0
        ? detailRows
        : [{ Mensaje: 'No hay movimientos registrados para este periodo.' }]
    );
    XLSX.utils.book_append_sheet(workbook, wsDetail, 'Detalle Movimientos');
    sheetsAdded++;
  }

  if (vis.showAnnualMatrix) {
    const monthlyRows = MONTH_NAMES.map((monthName, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      const prefix = `${yearForMatrix}-${mm}`;
      const monthItems = sorted.filter((e) => e.date.startsWith(prefix));
      const row: Record<string, string | number> = {
        Mes: `${monthName} ${yearForMatrix}`,
        Movimientos: monthItems.length,
        'Cuota Ordinaria': monthItems
          .filter((e) => e.scope === 'cuota_ordinaria')
          .reduce((a, b) => a + b.amount, 0),
        'Extraordinario Compartido': monthItems
          .filter((e) => e.scope === 'extraordinario_compartido')
          .reduce((a, b) => a + b.amount, 0),
        'Gasto Personal': monthItems
          .filter((e) => e.scope === 'personal')
          .reduce((a, b) => a + b.amount, 0),
        'Total Mes': monthItems.reduce((a, b) => a + b.amount, 0),
      };
      if (vis.showEvidenceDetails) {
        row['Con Evidencia'] = monthItems.filter((e) => e.hasEvidence).length;
      }
      return row;
    });
    const wsMonthly = XLSX.utils.json_to_sheet(monthlyRows);
    XLSX.utils.book_append_sheet(workbook, wsMonthly, 'Resumen Mensual');
    sheetsAdded++;
  }

  if (vis.showCategories) {
    const catRows = EXPENSE_CATEGORIES.map((category) => {
      const items = sorted.filter((e) => e.category === category);
      const total = items.reduce((a, b) => a + b.amount, 0);
      return {
        Categoria: category,
        Movimientos: items.length,
        Total: total,
        'Participacion (%)': totalAmount > 0 ? Number(((total / totalAmount) * 100).toFixed(2)) : 0,
      };
    });
    const wsCategory = XLSX.utils.json_to_sheet(catRows);
    XLSX.utils.book_append_sheet(workbook, wsCategory, 'Por Categoria');
    sheetsAdded++;
  }

  if (sheetsAdded === 0) {
    const wsEmpty = XLSX.utils.aoa_to_sheet([
      ['Selecciona al menos una sección para incluir en el reporte de Excel.'],
    ]);
    XLSX.utils.book_append_sheet(workbook, wsEmpty, 'Aviso');
  }

  XLSX.writeFile(workbook, `ClariCuenta_Auditoria_${fileSlug}.xlsx`);
}
