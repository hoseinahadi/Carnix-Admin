# Supplier price extraction

Install PyMuPDF in the Python environment used to run this script. On Windows, run from PowerShell in the Admin folder with the Python launcher (this avoids the Microsoft Store `python.exe` alias):

    py -3 -m pip install pymupdf
    py -3 scripts/supplier-prices/extract.py hamgam "supplier.pdf" "review.csv"

Use `mehrkhah` or `barazesh` for the other layouts. Specify `--currency IRR` or `--currency IRT` only after confirming the source currency. Amounts are preserved in the original unit. Every row remains a candidate for review. The page number points to the source for checking. Inspect unresolved descriptions and unmatched parts before importing anything into the catalog. If `py -3` selects a Python environment that does not have PyMuPDF installed, install the package with that exact environment's interpreter and use the same interpreter to run the extractor.
