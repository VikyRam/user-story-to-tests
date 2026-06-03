const fs = require('fs');
const path = require('path');
const html2pdf = require('html2pdf.js');

const htmlFilePath = path.join(__dirname, 'System_Architecture_Presentation.html');
const pdfFilePath = path.join(__dirname, 'System_Architecture_Presentation.pdf');

try {
  const htmlContent = fs.readFileSync(htmlFilePath, 'utf-8');
  
  const element = document.createElement('div');
  element.innerHTML = htmlContent;
  
  const opt = {
    margin: 10,
    filename: pdfFilePath,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2 },
    jsPDF: { orientation: 'portrait', unit: 'mm', format: 'a4' }
  };
  
  html2pdf().set(opt).from(element).save();
  console.log(`✓ PDF generated: ${pdfFilePath}`);
} catch (error) {
  console.error('Error:', error.message);
}
