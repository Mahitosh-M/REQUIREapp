import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastProvider } from '../../src/components/ui';
import { CompanyOrderDownloadDialog } from '../../src/components/CompanyOrderDownloadDialog';
import { buildCompanyOrderDraft } from '../../src/utils/companyOrderExport';
import '../../src/styles.css';

const products = new Map();
const requirements = [];
const add = (id, quantityA, quantityB, name) => {
  products.set(id, { id, name, companyId: 'company-test', packaging: '10 x 10' });
  for (const [shop, quantity] of [['SHOP_A', quantityA], ['SHOP_B', quantityB]]) if (quantity) requirements.push({
    id: `${shop}_${id}`, productId: id, requestingShopId: shop, status: 'required', quantityReference: quantity,
    createdAt: null, updatedAt: null, sourceShopId: null, destinationShopId: null, createdBy: 'local-test'
  });
};
add('p1', '20 pcs', '10 pieces', 'AMOXICILLIN 500 MG CAPSULES');
add('p2', '1 box', '10 pcs', 'MIXED UNIT PRODUCT');
for (let i = 3; i <= 55; i++) add(`p${i}`, `${i} pcs`, `${i} pcs`, `TEST PRODUCT ${String(i).padStart(2, '0')} - ${'Extended release tablets and pharmaceutical packaging information '.repeat(i === 3 ? 2 : 1)}`);
function App() {
  const [rows, setRows] = useState(requirements);
  window.exportCheck = { changeSource: () => setRows(rows.map((row) => row.id === 'SHOP_A_p1' ? { ...row, quantityReference: '21 pcs' } : row)) };
  const draft = buildCompanyOrderDraft('company-test', 'CIPLA PHARMACEUTICALS PRIVATE LIMITED', rows, products);
  return <ToastProvider><CompanyOrderDownloadDialog draft={draft} onClose={() => undefined} /></ToastProvider>;
}
createRoot(document.getElementById('root')).render(<App />);
