#!/usr/bin/env bash
# Lấy CSDL bài hát + Kinh Thánh (tccd_mtl.json, SQLite) từ ứng dụng "Trình Chiếu Cơ Đốc" đã cài trên máy → data/tccd.db
#   bash .claude/skills/church-slides/scripts/extract-db.sh [đường-dẫn-file-.jar]
# Không cần mở ứng dụng. Chạy lại bất cứ lúc nào (vd sau khi ứng dụng cập nhật): file mới được kiểm tra toàn vẹn rồi mới thay file cũ.
# Mã thoát: 0 = xong, 3 = không tìm thấy ứng dụng / file dữ liệu, 4 = file lấy ra bị hỏng (file cũ được giữ nguyên).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
OUT="$ROOT/data/tccd.db"

# tên thư mục .app có dấu tiếng Việt nên tìm theo tên file .jar bên trong (TrinhChieuCoDoc-<phiên bản>-all.jar), lấy bản mới nhất
JAR="${1:-}"
if [ -z "$JAR" ]; then
  JAR="$(ls -1 /Applications/*/Contents/app/TrinhChieuCoDoc-*-all.jar "$HOME"/Applications/*/Contents/app/TrinhChieuCoDoc-*-all.jar 2>/dev/null | sort -V | tail -1 || true)"
fi
if [ -z "$JAR" ] || [ ! -f "$JAR" ]; then
  echo "KHÔNG THẤY ỨNG DỤNG Trình Chiếu Cơ Đốc. Tải bản macOS tại mediatinlanh.com/phan-mem, kéo vào thư mục Applications (không cần mở), rồi chạy lại." >&2
  echo "Hoặc truyền thẳng đường dẫn file .jar: bash $0 <file.jar>" >&2
  exit 3
fi
if ! unzip -l "$JAR" 2>/dev/null | grep -q "tccd_mtl.json"; then
  echo "File $JAR không chứa tccd_mtl.json — có thể ứng dụng đổi cách đóng gói; xem duLieu_huongDan.md." >&2
  exit 3
fi

mkdir -p "$ROOT/data"
TMP="$OUT.tmp.$$"
trap 'rm -f "$TMP"' EXIT
unzip -p "$JAR" tccd_mtl.json > "$TMP"

# kiểm tra file lấy ra dùng được trước khi thay file cũ
if [ "$(sqlite3 -readonly "$TMP" 'PRAGMA quick_check;' 2>/dev/null | head -1)" != "ok" ]; then
  echo "File lấy ra bị hỏng (quick_check không ok) — giữ nguyên file cũ." >&2; exit 4
fi
for t in TC_ThanhCa TC_Loi KT_Cau KT_Sach KT_BanDich; do
  sqlite3 -readonly "$TMP" "SELECT 1 FROM $t LIMIT 1;" >/dev/null 2>&1 || { echo "Thiếu bảng $t trong file lấy ra — giữ nguyên file cũ." >&2; exit 4; }
done

if [ -f "$OUT" ] && cmp -s "$TMP" "$OUT"; then
  echo "data/tccd.db đã là bản mới nhất (không đổi)."
else
  mv "$TMP" "$OUT"; trap - EXIT
  echo "ĐÃ LẤY: data/tccd.db  (từ $(basename "$JAR"))"
fi
q() { sqlite3 -readonly "$OUT" "$1"; }
echo "  Thánh Ca: $(q 'SELECT count(*) FROM TC_ThanhCa WHERE ID_TC_NgonNgu=1 AND ID_TC_TheLoai=1;') bài · Tôn Vinh Chúa Hằng Hữu: $(q 'SELECT count(*) FROM TC_ThanhCa WHERE ID_TC_NgonNgu=1 AND ID_TC_TheLoai=2;') bài · Kinh Thánh Đối Đáp: $(q 'SELECT count(*) FROM TC_ThanhCa WHERE ID_TC_NgonNgu=1 AND ID_TC_TheLoai=3;') bài · Kinh Thánh: $(q 'SELECT count(*) FROM KT_Cau;') câu"
echo "Kiểm tra lỗi dữ liệu: node .claude/skills/church-slides/scripts/lint-db.js"
