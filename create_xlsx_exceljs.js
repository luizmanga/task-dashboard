const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

(async () => {
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('Produtos');

  // Add headers and data
  ws.columns = [
    { header: 'Produto', key: 'produto', width: 20 },
    { header: 'Valor', key: 'valor', width: 12 },
    { header: 'Quantidade', key: 'quantidade', width: 12 },
    { header: 'Total', key: 'total', width: 12 }
  ];

  ws.addRows([
    { produto: 'Notebook Dell', valor: 3500, quantidade: 2, total: 7000 },
    { produto: 'Mouse Logitech', valor: 50, quantidade: 10, total: 500 },
    { produto: 'Teclado Mecânico', valor: 150, quantidade: 5, total: 750 },
    { produto: 'Monitor LG 27"', valor: 800, quantidade: 3, total: 2400 }
  ]);

  // Create a simple 100x100 red PNG (base64)
  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAADIAAABCCAYAAAAbFHBYAAAALElEQVR42u3BAQEAAAQAoHxXwDLAwDATUQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB8DrTEABZ0aEQAAAABJRU5ErkJggg==';
  const imgBuffer = Buffer.from(pngBase64, 'base64');
  const imgPath = path.join(process.cwd(), 'test_img.png');
  fs.writeFileSync(imgPath, imgBuffer);

  // Add image to worksheet (embedded in Excel)
  const imageId = workbook.addImage({
    filename: imgPath,
    extension: 'png'
  });
  ws.addImage(imageId, 'E2:F5');

  await workbook.xlsx.writeFile('test_with_images.xlsx');
  console.log('Created test_with_images.xlsx with embedded image');
  fs.unlinkSync(imgPath);
})();
