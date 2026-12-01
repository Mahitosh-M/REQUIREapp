import type { CellObject, SheetData } from 'write-excel-file/browser';
import { companyOrderDate, type FinalizedCompanyOrder } from './companyOrderExport';

const textCell = (value: string, options: Partial<CellObject> = {}): CellObject => ({ type: String, value, ...options });
export const companyOrderSheetOptions = {
  sheet: 'Final requirements', columns: [{ width: 8 }, { width: 58 }, { width: 24 }, { width: 28 }], stickyRowsCount: 5
};
export const companyOrderSheetData = (order: FinalizedCompanyOrder): SheetData => [
  [textCell(order.companyName, { fontSize: 20, fontWeight: 'bold', textColor: '#151E3A', columnSpan: 4, height: Math.max(34, Math.ceil(order.companyName.length / 65) * 26), wrap: true }), null, null, null],
  [textCell('Finalized requirements', { columnSpan: 4, fontSize: 12, height: 23 }), null, null, null],
  [textCell(`Date: ${companyOrderDate(order)}`, { columnSpan: 4, textColor: '#4B5264', height: 23 }), null, null, null],
  [null, null, null, null],
  ['No.', 'Product', 'Packaging', 'Final quantity'].map((value) => textCell(value, {
    fontWeight: 'bold', backgroundColor: '#151E3A', textColor: '#FFFFFF', height: 28, alignVertical: 'center'
  })),
  ...order.lines.map((line, index) => {
    const style: Partial<CellObject> = { wrap: true, alignVertical: 'center', height: Math.max(30, Math.ceil(line.productName.length / 48) * 17 + 10, Math.ceil(line.quantity.length / 22) * 17 + 10),
      backgroundColor: index % 2 ? '#F7F8FB' : '#FFFFFF', borderColor: '#D6DBE5', borderStyle: 'thin' };
    return [{ type: Number, value: index + 1, ...style }, textCell(line.productName, style), textCell(line.packaging, style), textCell(line.quantity, style)];
  })
];
