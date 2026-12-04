import argparse
import csv
import re
from pathlib import Path

import pymupdf

DIGITS = str.maketrans(
    "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٬",
    "01234567890123456789,",
)
FONT = {0xF000 + i: i for i in range(32, 127)}
PRICE = re.compile(r"(?<![\d,])\d{1,3}(?:,\d{3})+(?![\d,])")
CODE = re.compile(r"(?<![\d,])\d{9,14}(?![\d,])")
COLUMNS = ["supplier", "page", "supplier_code", "description", "amount", "currency", "price_basis", "status"]


def extract(path, supplier, currency):
    basis = {"hamgam": "factory", "mehrkhah": "dealer_with_vat", "barazesh": ""}[supplier]
    with pymupdf.open(path) as document:
        for page in document:
            lines = page.get_text().translate(FONT).translate(DIGITS).splitlines()
            pending = []
            for line in lines:
                line = line.strip()
                if not line:
                    continue
                if re.fullmatch(r"[–—-]", line):
                    pending.clear()
                    continue
                match = PRICE.search(line)
                if not match:
                    pending.append(line)
                    continue
                context = " ".join(pending + [line[:match.start()].strip()]).strip()
                pending.clear()
                code = CODE.search(context) if supplier == "hamgam" else None
                description = context[code.end():].strip() if code else context
                description = re.sub(r"^\d{1,3}\s+(?=[^\d])", "", description).strip()
                if supplier == "barazesh" and not re.search(r"[\u0600-\u06ff]", description):
                    status = "missing_description"
                elif supplier == "hamgam" and not code:
                    status = "missing_supplier_code"
                elif not currency:
                    status = "currency_confirmation"
                else:
                    status = "review"
                yield {
                    "supplier": supplier, "page": page.number + 1,
                    "supplier_code": code.group() if code else "",
                    "description": description,
                    "amount": int(match.group().replace(",", "")),
                    "currency": currency, "price_basis": basis, "status": status,
                }


def main():
    parser = argparse.ArgumentParser(description="Extract supplier price candidates for review.")
    parser.add_argument("supplier", choices=["hamgam", "mehrkhah", "barazesh"])
    parser.add_argument("pdf", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--currency", choices=["IRR", "IRT"])
    args = parser.parse_args()
    currency = args.currency or ("IRR" if args.supplier == "hamgam" else "")
    rows = list(extract(args.pdf, args.supplier, currency))
    if not rows:
        parser.exit(1, "No supported price rows found. Check the PDF text layer.\n")
    with args.csv.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} price candidates extracted to {args.csv}")


if __name__ == "__main__":
    main()
