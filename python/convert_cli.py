"""CLI kecil untuk konversi file — dipanggil Node via subprocess.

Pemakaian: python convert_cli.py <src> <dst> <pdf|docx>
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from tools.documents import handle_documents  # noqa: E402


def main() -> None:
    if len(sys.argv) < 4:
        print(json.dumps({"error": "pemakaian: convert_cli.py <src> <dst> <pdf|docx>"}))
        sys.exit(2)
    src, dst, to = sys.argv[1], sys.argv[2], sys.argv[3]
    op = "jadi_pdf" if to == "pdf" else "jadi_docx"
    try:
        result = handle_documents({"path": src, "op": op, "output_path": dst})
        print(result)
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
