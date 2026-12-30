import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AuditReport } from '../types/audit.ts';

function sanitizeFilenamePart(host: string): string {
  return host.replace(/[^a-zA-Z0-9.-]/g, '_').slice(0, 60) || 'website';
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadKeywordsCsv(report: AuditReport): void {
  const keywords = report.aiReport?.keywordSuggestions ?? [];
  if (keywords.length === 0) return;

  const headers = [
    'Keyword',
    'Search Intent',
    'Priority',
    'Difficulty (AI estimate)',
    'Volume Band (AI estimate)',
    'Recommended Placement',
    'Data Source',
    'Audited URL',
  ];

  const rows = keywords.map((kw) => [
    kw.keyword,
    kw.intent,
    kw.priority,
    kw.difficultyEstimate,
    kw.volumeBandEstimate,
    kw.recommendedPlacement,
    'AI estimate',
    report.snapshot.finalUrl,
  ]);

  const csvContent = [headers, ...rows]
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute(
    'download',
    `sitescore-keywords-${sanitizeFilenamePart(report.snapshot.hostname)}-${dateStr}.csv`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function statusLabel(status: string): string {
  if (status === 'pass') return 'Pass';
  if (status === 'warning') return 'Warning';
  if (status === 'fail') return 'Fail';
  return 'Not measured';
}

export function downloadFullPdfReport(report: AuditReport): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 44;

  const addSectionTitle = (title: string) => {
    if (y > 700) {
      doc.addPage();
      y = 48;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 6;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(1);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 118, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('SiteScore Audit Report', margin, 46);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(203, 213, 225);
  doc.text(report.snapshot.finalUrl, margin, 68, { maxWidth: pageWidth - margin * 2 - 120 });
  const dateFormatted = new Date(report.snapshot.fetchedAt).toLocaleString();
  doc.text(`Generated: ${dateFormatted}`, margin, 88);

  // Score callout box on banner right
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(pageWidth - margin - 92, 26, 92, 66, 6, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text(String(report.overallScore), pageWidth - margin - 46, 60, { align: 'center' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`OUT OF 100 (${report.overallGrade})`, pageWidth - margin - 46, 78, {
    align: 'center',
  });

  y = 142;

  // Score Methodology note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const splitNote = doc.splitTextToSize(report.scoreExplanation, pageWidth - margin * 2);
  doc.text(splitNote, margin, y);
  y += splitNote.length * 12 + 12;

  // Category Score Summary Table
  addSectionTitle('1. Category Score Summary');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Category', 'Score', 'Weight', 'Pass', 'Warning', 'Fail', 'Not measured']],
    body: report.categoryScores.map((c) => [
      c.label,
      c.score !== null ? `${c.score}/100` : 'Not measured',
      `${c.weightPercent}%`,
      String(c.passCount),
      String(c.warningCount),
      String(c.failCount),
      String(c.notMeasuredCount),
    ]),
    styles: { fontSize: 8.5, cellPadding: 6, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

  // Executive Summary
  if (report.aiReport?.executiveSummary) {
    addSectionTitle('2. Executive Summary (AI Analysis)');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    const summaryLines = doc.splitTextToSize(
      report.aiReport.executiveSummary,
      pageWidth - margin * 2
    );
    doc.text(summaryLines, margin, y);
    y += summaryLines.length * 13 + 18;
  }

  // Measured SEO & Technical Checks
  addSectionTitle('3. SEO & Technical Audit Checks');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Area', 'Check', 'Status', 'Measured Value', 'How to Fix']],
    body: report.checks.map((c) => [
      c.checklistArea,
      c.title,
      statusLabel(c.status),
      c.measuredValue,
      c.howToFix,
    ]),
    columnStyles: {
      0: { cellWidth: 64 },
      1: { cellWidth: 96 },
      2: { cellWidth: 62 },
      3: { cellWidth: 88 },
      4: { cellWidth: 'auto' },
    },
    styles: { fontSize: 7.5, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

  // Content Recommendations & 10 Blog Ideas
  if (report.aiReport) {
    addSectionTitle('4. Content Recommendations');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Priority', 'Recommendation', 'Recommended Action']],
      body: report.aiReport.contentRecommendations.map((r) => [
        r.priority,
        r.title,
        `${r.action} (${r.rationale})`,
      ]),
      columnStyles: {
        0: { cellWidth: 54 },
        1: { cellWidth: 145 },
        2: { cellWidth: 'auto' },
      },
      styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

    addSectionTitle('5. 10 Blog Post Ideas');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['#', 'Title', 'Target Keyword', 'Intent', 'Format']],
      body: report.aiReport.blogIdeas.map((b) => [
        String(b.number),
        b.title,
        b.targetKeyword,
        b.searchIntent,
        b.format,
      ]),
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 215 },
        2: { cellWidth: 115 },
        3: { cellWidth: 74 },
        4: { cellWidth: 'auto' },
      },
      styles: { fontSize: 7.8, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

    addSectionTitle('6. Keyword Suggestions (AI estimate)');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Note: Keyword difficulty and volume bands are qualitative AI estimates, not live search-engine API metrics.',
      margin,
      y
    );
    y += 10;
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Keyword', 'Intent', 'Difficulty (est.)', 'Volume Band (est.)', 'Placement']],
      body: report.aiReport.keywordSuggestions.map((k) => [
        k.keyword,
        k.intent,
        k.difficultyEstimate,
        k.volumeBandEstimate,
        k.recommendedPlacement,
      ]),
      styles: { fontSize: 7.8, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

    addSectionTitle('7. AI Search Optimization Tips');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Platform', 'Priority', 'Readiness & Recommendations']],
      body: report.aiReport.aiSearchTips.map((t) => [
        t.platform,
        t.priority,
        `${t.readinessNote}\n- ${t.recommendations.join('\n- ')}`,
      ]),
      columnStyles: {
        0: { cellWidth: 112 },
        1: { cellWidth: 52 },
        2: { cellWidth: 'auto' },
      },
      styles: { fontSize: 7.8, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;

    addSectionTitle('8. Top 10 Priority Action Plan');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Rank', 'Action', 'Impact / Effort', 'Owner', 'Implementation Steps']],
      body: report.aiReport.priorityActionPlan.map((a) => [
        String(a.rank),
        a.title,
        `${a.impact} / ${a.effort}`,
        a.owner,
        a.steps,
      ]),
      columnStyles: {
        0: { cellWidth: 32 },
        1: { cellWidth: 120 },
        2: { cellWidth: 74 },
        3: { cellWidth: 76 },
        4: { cellWidth: 'auto' },
      },
      styles: { fontSize: 7.6, cellPadding: 5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
  }

  // Page footers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `SiteScore – Digital Marketing Audit Tool · ${report.snapshot.hostname}`,
      margin,
      doc.internal.pageSize.getHeight() - 20
    );
    doc.text(
      `Page ${i} of ${pageCount}`,
      pageWidth - margin,
      doc.internal.pageSize.getHeight() - 20,
      { align: 'right' }
    );
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  doc.save(
    `sitescore-audit-${sanitizeFilenamePart(report.snapshot.hostname)}-${dateStr}.pdf`
  );
}
