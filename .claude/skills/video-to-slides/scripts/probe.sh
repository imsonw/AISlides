#!/bin/zsh
# Dò thời điểm từng câu phụ đề trong video bằng các bảng ảnh (contact sheet).
#   probe.sh <video> <thư-mục-ra> [fps=1] [crop=640:70:0:290]
# Sinh <thư-mục-ra>/strip_NN.jpg: mỗi ảnh là DẢI PHỤ ĐỀ của 60 khung liên tiếp, xếp lưới 3 cột x 20 hàng,
# đọc từ TRÁI qua PHẢI, TRÊN xuống DƯỚI. Khung thứ k (k = hàng*3 + cột, đếm từ 0) của strip_NN
# ứng với giây:  ((NN-1)*60 + k) / fps.
# Và <thư-mục-ra>/overview.jpg: toàn khung hình mỗi 15 giây, để biết video có bao nhiêu cảnh.
# crop mặc định = dải đáy của video 640x360; đổi nếu video khác kích thước hoặc phụ đề ở chỗ khác.
set -e
video="$1"; out="${2:A}"; fps="${3:-1}"; crop="${4:-640:70:0:290}"
mkdir -p "$out/_f"
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height -of compact "$video"
ffmpeg -v error -y -i "$video" -vf "fps=$fps" -q:v 3 "$out/_f/%05d.jpg"
n=$(ls "$out/_f" | wc -l | tr -d ' ')
ffmpeg -v error -y -framerate 1 -i "$out/_f/%05d.jpg" -vf "crop=$crop,tile=3x20" "$out/strip_%02d.jpg"
ffmpeg -v error -y -i "$video" -vf "fps=1/15,scale=320:-1,tile=4x8" -frames:v 1 "$out/overview.jpg"
rm -rf "$out/_f"
echo "OK: $n khung @ ${fps}fps -> $out/strip_*.jpg (3 cột x 20 hàng, 60 khung/ảnh), $out/overview.jpg"
