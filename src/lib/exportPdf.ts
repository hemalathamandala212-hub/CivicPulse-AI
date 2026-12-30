import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime } from './api';

export function exportInvestigationPdf(brief: any): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const inc = brief.incident;

  // Header band
  doc.setFillColor(7, 13, 26);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(34, 211, 238);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('CIVICPULSE AI · INFRASTRUCTURE INVESTIGATION REPORT', 40, 32);

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(18);
  doc.text(`${inc.tracking_code}: ${inc.title}`.slice(0, 68), 40, 56);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Generated ${formatDateTime(brief.generatedAt)} · Location: ${inc.location_name} (${inc.ward}) · Provider: ${
      brief.provider === 'gemini' ? 'Gemini AI (Live)' : 'Rule-Based Evidence Summary'
    }`,
    40,
    74
  );

  let y = 112;

  // Risk & Overview summary strip
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, y, pageWidth - 80, 56, 4, 4, 'FD');

  const metaCols = [
    ['Category', inc.category],
    ['Severity / Status', `${inc.severity} · ${inc.status}`],
    ['Risk Index', `${inc.risk_score}/100 (${inc.risk_tier})`],
    ['Coordinates', `${Number(inc.latitude).toFixed(4)}, ${Number(inc.longitude).toFixed(4)}`],
  ];
  metaCols.forEach(([label, val], idx) => {
    const x = 52 + idx * ((pageWidth - 104) / 4);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, y + 20);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(String(val).slice(0, 28), x, y + 38);
    doc.setFont('helvetica', 'normal');
  });

  y += 78;

  // Executive Summary
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Executive Summary', 40, y);
  y += 14;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  const summaryLines = doc.splitTextToSize(brief.executiveSummary || '', pageWidth - 80);
  doc.text(summaryLines, 40, y);
  y += summaryLines.length * 13 + 16;

  // Seven Investigation Findings
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Investigation Findings', 40, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    head: [['Investigation Question', 'Evidence-Based Finding']],
    body: (brief.answers || []).map((a: any) => [a.question, a.answer]),
    margin: { left: 40, right: 40 },
    headStyles: { fillColor: [12, 21, 39], textColor: [248, 250, 252], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59], cellPadding: 6 },
    columnStyles: { 0: { cellWidth: 165, fontStyle: 'bold' } },
  });

  y = (doc as any).lastAutoTable.finalY + 20;

  // Risk Factor Breakdown
  if (brief.riskFactors?.length) {
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Explainable Risk Factor Breakdown', 40, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      head: [['Factor', 'Score', 'Explanation']],
      body: brief.riskFactors.map((f: any) => [f.label, `${f.score} / ${f.maxScore}`, f.explanation]),
      margin: { left: 40, right: 40 },
      headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontSize: 9 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59], cellPadding: 5 },
      columnStyles: { 0: { cellWidth: 150 }, 1: { cellWidth: 65, halign: 'right' } },
    });
    y = (doc as any).lastAutoTable.finalY + 20;
  }

  // Related / Correlated Incidents
  if (brief.relatedIncidents?.length) {
    autoTable(doc, {
      startY: y,
      head: [['Related ID', 'Category', 'Relation Type', 'Dist.', 'Confidence', 'Note']],
      body: brief.relatedIncidents.map((r: any) => [
        r.tracking_code,
        r.category,
        r.relationship_type.replace(/_/g, ' '),
        `${Math.round(r.distance_meters)}m`,
        `${Math.round(r.confidence * 100)}%`,
        r.explanation,
      ]),
      margin: { left: 40, right: 40 },
      headStyles: { fillColor: [12, 21, 39], textColor: [248, 250, 252], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59], cellPadding: 4 },
      columnStyles: { 5: { cellWidth: 165 } },
    });
    y = (doc as any).lastAutoTable.finalY + 20;
  }

  // Prior Repair History
  if (brief.repairs?.length) {
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Officer', 'Action Taken', 'Materials', 'Status']],
      body: brief.repairs.map((rp: any) => [
        formatDateTime(rp.created_at),
        rp.officer_name || 'Assigned Officer',
        rp.action_taken,
        rp.materials_used || '—',
        rp.quality_status,
      ]),
      margin: { left: 40, right: 40 },
      headStyles: { fillColor: [8, 145, 178], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59], cellPadding: 5 },
    });
    y = (doc as any).lastAutoTable.finalY + 20;
  }

  // Responsible AI Disclaimer Footer
  const pageHeight = doc.internal.pageSize.getHeight();
  const disclaimerY = Math.min(pageHeight - 54, Math.max(y, pageHeight - 62));
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const discLines = doc.splitTextToSize(`Responsible AI Notice: ${brief.disclaimer}`, pageWidth - 80);
  doc.text(discLines, 40, disclaimerY);

  doc.save(`CivicPulse-Investigation-${inc.tracking_code}.pdf`);
}
