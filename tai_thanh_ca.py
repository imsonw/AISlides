"""
Tải toàn bộ slide Thánh Ca (903 bài, PowerPoint) từ
https://mediatinlanh.com/nhac-thanh/thanh-ca/

Chạy:  python tai_thanh_ca.py
Chỉ dùng thư viện chuẩn của Python 3 (không cần pip install).
Chạy lại bất cứ lúc nào: file đã tải đủ sẽ được bỏ qua.
"""
import html, http.cookiejar, json, os, re, sys, time, urllib.parse, urllib.request

PAGE = "https://mediatinlanh.com/nhac-thanh/thanh-ca/"
AJAX = "https://mediatinlanh.com/wp-admin/admin-ajax.php"
OUT_DIR = "ThanhCa_903_bai"
DELAY = 1.0        # nghỉ giữa các file (giây) để không làm quá tải máy chủ
RETRIES = 3

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
opener.addheaders = [("User-Agent", "Mozilla/5.0"), ("Referer", PAGE)]


def get(url, data=None, timeout=60):
    if data is not None:
        data = urllib.parse.urlencode(data).encode()
    return opener.open(url, data=data, timeout=timeout)


def safe_name(name):
    name = re.sub(r'[\\/:*?"<>|]', "_", name).strip().rstrip(".")
    return name or "untitled"


def list_files():
    page = get(PAGE).read().decode("utf-8", "ignore")
    nonce = re.search(r'"refresh_nonce":"([^"]+)"', page).group(1)
    mod = re.search(r"data-token='([^']+)' data-account-id='([^']+)'", page)
    token, account = mod.group(1), mod.group(2)
    resp = get(AJAX, {
        "action": "useyourdrive-get-filelist", "listtoken": token,
        "_ajax_nonce": nonce, "id": "", "account_id": account,
        "lastpath": "bnVsbA==", "sort": "name:asc", "deep": "0",
        "query": "", "page_url": PAGE,
    }, timeout=180).read()
    body = json.loads(resp)["html"]
    links = re.findall(
        r"class='entry_action_download\s*' href='([^']+)' download='[^']*' data-name='([^']+)'",
        body)
    return [(html.unescape(u), html.unescape(n)) for u, n in links]


def download(url, path):
    tmp = path + ".part"
    with get(url, timeout=300) as r, open(tmp, "wb") as f:
        while chunk := r.read(1 << 16):
            f.write(chunk)
    with open(tmp, "rb") as f:
        if f.read(2) != b"PK":      # .pptx hợp lệ luôn bắt đầu bằng "PK"
            os.remove(tmp)
            raise ValueError("nội dung tải về không phải file PowerPoint")
    os.replace(tmp, path)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Đang lấy danh sách file...")
    files = list_files()
    print(f"Tìm thấy {len(files)} file. Lưu vào thư mục: {OUT_DIR}\n")
    failed = []
    for i, (url, name) in enumerate(files, 1):
        path = os.path.join(OUT_DIR, safe_name(name))
        if os.path.exists(path) and os.path.getsize(path) > 0:
            print(f"[{i}/{len(files)}] đã có, bỏ qua: {name}")
            continue
        for attempt in range(1, RETRIES + 1):
            try:
                print(f"[{i}/{len(files)}] {name}")
                download(url, path)
                break
            except Exception as e:
                print(f"   lỗi lần {attempt}: {e}")
                time.sleep(5 * attempt)
        else:
            failed.append(name)
        time.sleep(DELAY)
    print(f"\nXong. Thành công: {len(files) - len(failed)}, lỗi: {len(failed)}")
    if failed:
        print("Chạy lại script để thử tải lại các file lỗi.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("\nĐã dừng. Chạy lại để tải tiếp.")
