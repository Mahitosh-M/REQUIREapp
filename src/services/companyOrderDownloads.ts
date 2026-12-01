import { companyOrderDate, companyOrderFilename, type FinalizedCompanyOrder } from '../utils/companyOrderExport';

export const createCompanyOrderPdf = async (order: FinalizedCompanyOrder): Promise<Blob> => {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  pdf.setProperties({ title: `${order.companyName} - Requirements`, subject: 'Finalized company requirements', creator: 'REQUIREapp' });
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(19);
  const heading = pdf.splitTextToSize(order.companyName, 182) as string[];
  const lastHeadingY = 18 + (heading.length - 1) * 8;
  const tableTop = lastHeadingY + 23;
  autoTable(pdf, {
    startY: tableTop, margin: { top: tableTop, bottom: 17, left: 14, right: 14 },
    head: [['No.', 'Product', 'Packaging', 'Final quantity']],
    body: order.lines.map((line, index) => [String(index + 1), line.productName, line.packaging, line.quantity]),
    theme: 'grid', rowPageBreak: 'avoid', showHead: 'everyPage',
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 3, textColor: [24, 30, 46], lineColor: [214, 219, 229], lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: [21, 30, 58], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 248, 251] },
    columnStyles: { 0: { cellWidth: 13 }, 1: { cellWidth: 94 }, 2: { cellWidth: 34 }, 3: { cellWidth: 41 } },
    willDrawPage: () => {
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(19); pdf.setTextColor(21, 30, 58);
      pdf.text(heading, 14, 18, { lineHeightFactor: 1.19 });
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(75, 82, 100);
      pdf.text('Finalized requirements', 14, lastHeadingY + 9); pdf.text(`Date: ${companyOrderDate(order)}`, 14, lastHeadingY + 15);
      pdf.setDrawColor(194, 154, 63); pdf.setLineWidth(0.8); pdf.line(14, tableTop - 4, 196, tableTop - 4);
    }
  });
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(95, 100, 112);
    pdf.text(`${order.lines.length} products`, 14, 288); pdf.text(`Page ${page} of ${pages}`, 196, 288, { align: 'right' });
  }
  return pdf.output('blob');
};
export const createCompanyOrderExcel = async (order: FinalizedCompanyOrder): Promise<Blob> => {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const { companyOrderSheetData, companyOrderSheetOptions } = await import('../utils/companyOrderSheet');
  return writeExcelFile(companyOrderSheetData(order), companyOrderSheetOptions, { fontFamily: 'Calibri', fontSize: 11 }).toBlob();
};
export const downloadCompanyOrder = async (order: FinalizedCompanyOrder, format: 'pdf' | 'xlsx') => {
  const blob = format === 'pdf' ? await createCompanyOrderPdf(order) : await createCompanyOrderExcel(order);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = companyOrderFilename(order, format);
  document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
};
