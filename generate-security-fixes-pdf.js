const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

(async () => {
  try {
    const browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();

    const htmlPath = path.join(__dirname, 'Security_Fixes_Before_After.html');
    const pdfPath  = path.join(__dirname, 'Security_Fixes_Before_After.pdf');

    await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle0', timeout: 60000 });

    await page.pdf({
      path: pdfPath,
      format: 'A4',
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      printBackground: true,
      timeout: 60000
    });

    await browser.close();

    const stats = fs.statSync(pdfPath);
    console.log(`PDF generated: Security_Fixes_Before_After.pdf`);
    console.log(`Location: ${pdfPath}`);
    console.log(`Size: ${(stats.size / 1024).toFixed(1)} KB`);
  } catch (err) {
    console.error('PDF generation failed:', err);
    process.exit(1);
  }
})();
