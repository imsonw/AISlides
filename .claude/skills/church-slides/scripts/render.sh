#!/bin/zsh
# Render .pptx thành ảnh PNG từng slide bằng Keynote, rồi ghép lưới xem nhanh (contact-*.jpg).
#   render.sh <file.pptx> <thư-mục-cha>
# Mỗi lần chạy xuất vào thư mục con mới <thư-mục-cha>/render-<giờ> và in đường dẫn ra stdout.
# Nếu lỗi "Connection is invalid (-609)": thoát Keynote rồi chạy lại.
set -e
pptx="${1:A}"
out="${2:A}/render-$(date +%H%M%S)"
mkdir -p "$out"
# thoát Keynote trước: nếu còn tài liệu cũ đang mở, "front document" có thể là bản cũ → xuất nhầm
osascript -e 'tell application "Keynote" to quit' >/dev/null 2>&1 || true
sleep 2
osascript >/dev/null <<EOF
tell application "Keynote"
  activate
  delay 3
  open (POSIX file "$pptx")
  delay 4
  export front document to (POSIX file "$out") as slide images with properties {image format:PNG, skipped slides:true}
  close front document saving no
end tell
EOF
node "${0:A:h}/contact-sheet.js" "$out" >/dev/null
echo "$out"
