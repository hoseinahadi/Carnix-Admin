# Supplier price extraction

Install PyMuPDF in the Python environment used to run this script. Run from the Admin folder:

    python scripts/supplier-prices/extract.py hamgam "supplier.pdf" "review.csv"

Use `mehrkhah` or `barazesh` for the other layouts. Specify `--currency IRR` or `--currency IRT` only after confirming the source currency. Amounts are preserved in the original unit. Every row remains a candidate for review. The page number points to the source for checking. Inspect unresolved descriptions and unmatched parts before importing anything into the catalog.
