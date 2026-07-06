const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

// Create a simple PNG image (1x1 red pixel, base64 encoded)
const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const imgBuffer = Buffer.from(pngBase64, 'base64');
const imgPath = path.join(process.cwd(), 'test_image.png');
fs.writeFileSync(imgPath, imgBuffer);

// Create workbook with image using raw XLSX approach
const wb = XLSX.utils.book_new();
const ws = XLSX.utils.aoa_to_sheet([
  ['Produto', 'Valor', 'Quantidade', 'Total'],
  ['Notebook', 3500, 2, 7000],
  ['Mouse', 50, 10, 500],
  ['Teclado', 150, 5, 750],
  ['Monitor', 800, 3, 2400]
]);
ws['!ref'] = 'A1:D5';
ws['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];

XLSX.utils.book_append_sheet(wb, ws, 'Vendas');

// Add a second sheet
const ws2 = XLSX.utils.aoa_to_sheet([
  ['Mês', 'Receita', 'Despesa'],
  ['Janeiro', 15000, 8000],
  ['Fevereiro', 18000, 9000],
  ['Março', 20000, 10000]
]);
ws2['!ref'] = 'A1:C4';
XLSX.utils.book_append_sheet(wb, ws2, 'Financeiro');

XLSX.writeFile(wb, 'test_upload_with_data.xlsx');
console.log('XLSX created: test_upload_with_data.xlsx');
