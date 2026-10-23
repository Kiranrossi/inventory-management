# User guide

`guide.html` is the source of `Modulr-Stock-User-Guide.pdf` (for the
business owner and staff). Screenshots in `img/` were taken from the live app
with a temporary demo account that was deleted afterwards.

To rebuild the PDF after editing `guide.html`:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --no-pdf-header-footer --print-to-pdf="$PWD/Modulr-Stock-User-Guide.pdf" \
  "file://$PWD/guide.html"
```
