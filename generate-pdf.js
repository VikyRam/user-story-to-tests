const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

(async () => {
  try {
    const browser = await puppeteer.launch({
      headless: 'new'
    });
    
    const page = await browser.newPage();
    const htmlPath = path.join(__dirname, 'System_Architecture_Presentation.html');
    const pdfPath = path.join(__dirname, 'System_Architecture_Presentation.pdf');
    
    // Load the HTML file
    await page.goto(`file://${htmlPath}`, { 
      waitUntil: 'networkidle0',
      timeout: 60000 
    });
    
    // Generate PDF
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      margin: { top: '20px', right: '20px', bottom: '20px', left: '20px' },
      printBackground: true,
      timeout: 60000
    });
    
    await browser.close();
    
    const stats = fs.statSync(pdfPath);
    console.log(`✓ PDF generated successfully: System_Architecture_Presentation.pdf`);
    console.log(`✓ Location: ${pdfPath}`);
    console.log(`✓ File size: ${(stats.size / 1024).toFixed(1)} KB`);
    
  } catch (error) {
    console.error('Error generating PDF:', error);
    process.exit(1);
  }
})();
