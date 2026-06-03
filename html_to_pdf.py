#!/usr/bin/env python3
import os
import sys

# Activate the virtual environment
venv_activate = os.path.join(os.path.dirname(__file__), 'pdf_env/bin/activate_this.py')
if os.path.exists(venv_activate):
    exec(open(venv_activate).read(), {'__file__': venv_activate})

from weasyprint import HTML

def convert_html_to_pdf():
    html_file = 'System_Architecture_Presentation.html'
    pdf_file = 'System_Architecture_Presentation.pdf'
    
    if not os.path.exists(html_file):
        print(f"Error: {html_file} not found")
        sys.exit(1)
    
    try:
        print(f"Converting {html_file} to PDF...")
        HTML(filename=html_file).write_pdf(pdf_file)
        print(f"✓ PDF generated successfully: {pdf_file}")
        print(f"✓ Location: {os.path.abspath(pdf_file)}")
        print(f"✓ File size: {os.path.getsize(pdf_file) / 1024:.1f} KB")
    except Exception as e:
        print(f"Error during conversion: {e}")
        sys.exit(1)

if __name__ == '__main__':
    convert_html_to_pdf()
