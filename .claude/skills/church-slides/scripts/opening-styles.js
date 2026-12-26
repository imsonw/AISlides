// Phong cách "sáng tạo" (design: "sang-tao") — NGUỒN DUY NHẤT của các kiểu slide mở đầu.
// build.js (dàn chữ), server/image-prompt.js (prompt vẽ ảnh) đều đọc ở đây; web chỉ giữ tên hiển thị và mã id.
//
// Các slide còn lại dùng bố cục `base` (co-dien | hien-dai), màu và font tựa theo kiểu (followLook trong opening-creative.js).
//   tone    light = chữ đậm trên nền sáng; dark = chữ sáng trên nền tối
//   layout  poster | night | airy | centre — hàm dàn chữ trong opening-creative.js
//   colors  paper = màu nền sau chữ, ink = chữ chính, theme / theme2 = dòng lớn / dòng sau của chủ đề, soft = ngày, tham chiếu
//
// Kiểu có ảnh cắt trong hình khối / mảng màu (rút từ các slide mở đầu Hội Thánh từng dùng): hình học, màu, font nằm ở
// opening-frames.json (web đọc cùng file để xem trước); ở đây chỉ thêm phần mô tả cho prompt vẽ ảnh.
const FRAMES = require("./opening-frames.json");
const DEFAULT_OPENING_STYLE = "minh-hoa-sang";
const OPENING_STYLES = {
  "minh-hoa-sang": {
    base: "hien-dai", tone: "light", layout: "poster",
    fonts: { theme: "Cormorant Garamond", text: "Cormorant Garamond", label: "Montserrat" },
    colors: { paper: "FBF1DC", ink: "0F4A4F", theme: "A52A20", theme2: "0F4A4F", soft: "8A4418", band: "06323A", bandText: "FBF1DC", bandLabel: "F2CF7E" },
    image: {
      medium: "Contemporary sacred-art illustration, flat layered shapes with sweeping curves",
      finish: "gouache and dry-brush texture, subtle paper grain, screen-print feel, modern stained-glass rhythm",
      light: "Bright, airy, joyful, broad rays of golden light",
      lights: ["Broad golden rays fanning down across the scene", "A huge glowing golden disc of light behind the subject", "Soft morning radiance spreading in wide curved bands"],
      palette: ["warm cream", "honey gold", "muted teal", "deep teal"],
      space: "The LEFT 55% of the frame is very light, almost empty warm cream with only faint soft curves, no figures and no detail, so dark overlaid text stays readable. The bottom 15% is simple and low-detail.",
      avoid: ["photorealism", "3D render", "dark background", "detailed faces", "neon colors"],
      ideaVi: "tranh minh họa phẳng tông sáng, mảng cong lớn, vân giấy",
      spaceVi: "chủ thể ở bên phải, bên trái là khoảng kem sáng để đặt chữ đậm",
    },
  },
  "hinh-bong-dem": {
    base: "hien-dai", tone: "dark", layout: "night",
    fonts: { theme: "Playfair Display", text: "Playfair Display", label: "Montserrat" },
    colors: { paper: "0B1B33", ink: "F3E3C3", theme: "F3E3C3", theme2: "E9C46A", soft: "E6CFA0" },
    image: {
      medium: "Minimalist silhouette illustration, flat vector-like shapes, vintage screen-print look",
      finish: "fine paper grain and stippled texture, crisp dark silhouettes against a smooth gradient sky",
      light: "One single focal light source, quiet, reverent",
      lights: ["One bright star high in the sky casting a narrow translucent beam onto the subject", "A low glowing moon behind the subject", "A warm band of first light along the horizon behind the silhouettes", "A single warm lamp glowing in the darkness"],
      palette: ["midnight navy", "muted slate", "warm sand gold", "pale cream"],
      space: "The LEFT 55% of the frame is smooth, empty dark night sky without detail, so light overlaid text stays readable. The top 18% is plain dark sky. The bottom 12% is solid dark ground.",
      avoid: ["photorealism", "3D render", "facial features", "bright daylight", "many colors"],
      ideaVi: "tranh hình bóng tối giản trên nền trời đêm chuyển màu",
      spaceVi: "chủ thể ở bên phải, trời đêm trống bên trái để đặt chữ sáng",
    },
  },
  "cat-giay": {
    base: "co-dien", tone: "light", layout: "centre",
    fonts: { theme: "Playfair Display", text: "Playfair Display", label: "Montserrat" },
    colors: { paper: "FFF8EA", ink: "24403A", theme: "9A3B1E", theme2: "24403A", soft: "7A4A1E" },
    image: {
      medium: "Layered paper-cut art, handmade cut-paper diorama with stacked sheets",
      finish: "crisp cut edges, soft real shadows between paper layers, visible paper fibre, elegant craft feel",
      light: "Soft warm light glowing from the centre opening, hopeful",
      lights: ["Warm light glowing from behind the innermost paper layer", "Soft even studio light with gentle shadows between the sheets"],
      palette: ["ivory cream", "terracotta", "sage green", "warm gold"],
      space: "The CENTRE of the frame (the middle 64% of the width and most of the height) is one plain, bright ivory paper sheet with no detail, so dark overlaid text stays readable; all cut-paper scenery forms a frame along the left, right and bottom edges.",
      avoid: ["photorealistic people", "dark background", "facial features", "origami clutter", "neon colors"],
      ideaVi: "tranh cắt giấy nhiều lớp, có bóng đổ giữa các lớp",
      spaceVi: "cảnh xếp thành khung ở hai bên và phía dưới, giữa là tờ giấy ngà trống để đặt chữ",
    },
  },
  "mau-nuoc": {
    base: "hien-dai", tone: "light", layout: "airy",
    fonts: { theme: "Playfair Display", text: "Cormorant Garamond", label: "Montserrat" },
    colors: { paper: "FBFAF5", ink: "23405A", theme: "23405A", theme2: "A8562A", soft: "5B6B63" },
    image: {
      medium: "Loose expressive watercolor painting on white cold-press paper",
      finish: "wet-on-wet washes, soft blooms and bleeding edges, delicate ink accents, generous untouched white paper",
      light: "Fresh, gentle, luminous, peaceful",
      lights: ["Pale morning light with transparent washes", "Soft golden light melting into the white paper", "Clear light after rain with fresh transparent colors"],
      palette: ["soft sky blue", "sage green", "peach", "warm ochre"],
      space: "The LEFT 58% of the frame is untouched white paper with only the faintest pale wash, so dark overlaid text stays readable; the painting fades out softly toward the left.",
      avoid: ["photorealism", "3D render", "heavy outlines", "dark background", "detailed faces"],
      ideaVi: "tranh màu nước loang nhẹ trên giấy trắng",
      spaceVi: "cảnh ở bên phải tan dần sang trái, chừa giấy trắng để đặt chữ đậm",
    },
  },
};

// ảnh cắt trong khung: chủ thể ở giữa, không cần chừa vùng chữ
const PHOTO = {
  medium: "Cinematic fine-art photograph with one clear, meaningful subject",
  finish: "crisp subject, shallow depth of field, rich natural texture",
  light: "Warm directional light, sincere, hopeful",
  avoid: ["stock-photo cliché", "HDR look", "collage", "borders or frames", "cluttered background"],
};
const CENTRED = "The main subject sits in the centre of the frame, large and complete within the middle 45% of the width; the outer left and right quarters are only simple background, because the picture will be cropped into a shaped frame. Fill the whole canvas edge to edge, no border.";
const CENTRED_COMPOSITION = "Main subject large in the centre of the frame; any person is seen from behind or in gentle profile, face not visible";
const inFrame = (over) => ({ ...PHOTO, space: CENTRED, composition: CENTRED_COMPOSITION, spaceVi: "chủ thể lớn ở giữa ảnh vì ảnh sẽ được cắt vào khung hình", ...over });
const FRAME_IMAGES = {
  "vet-co": inFrame({
    light: "Bright, tender backlight, warm and hopeful",
    lights: ["Bright sunrise backlight glowing behind the subject", "Soft pastel morning sky with gentle lens glow"],
    palette: ["soft aqua sky", "peach", "coral red", "warm white"],
    ideaVi: "ảnh chụp sáng, ngược nắng, cắt trong vệt cọ",
  }),
  "dong-que": {
    medium: "Vintage storybook illustration, fine ink line work with transparent watercolor wash",
    finish: "delicate pen hatching, aged warm paper tone, hand-painted biblical countryside detail",
    light: "Golden harvest light, peaceful, nostalgic",
    lights: ["A low red-orange sun in a pale golden sky", "Soft golden afternoon light over the fields"],
    palette: ["pale golden cream", "wheat yellow", "olive green", "muted crimson"],
    space: "The UPPER 55% of the frame is pale, almost empty golden-cream sky with only faint clouds, so dark overlaid text stays readable; all scenery and figures stay in the lower half and at the far right edge. The bottom centre is a simple, light field.",
    composition: "A wide panoramic landscape across the lower half; one figure at the far right edge seen from behind, face not visible",
    avoid: ["photorealism", "3D render", "dark sky", "detailed faces", "neon colors"],
    ideaVi: "tranh nét mực tô màu nước kiểu sách cũ, đồng quê thời Kinh Thánh",
    spaceVi: "nửa trên là trời vàng nhạt trống để đặt chữ, cảnh ở nửa dưới và mép phải",
  },
  "troi-song": {
    ...PHOTO,
    light: "Fresh, radiant daylight, joyful, free",
    lights: ["Brilliant clear daylight with a soft sun flare", "Fresh morning sun breaking through light clouds"],
    palette: ["vivid sky blue", "deep azure", "white", "touch of golden light"],
    space: "The LEFT 55% of the frame is clean open blue sky without detail, so white overlaid text stays readable. The bottom 28% is simple, because a wave graphic will cover it.",
    composition: "Main subject in the upper right 40% of the frame against open sky; any person is seen from behind, face not visible",
    ideaVi: "ảnh trời xanh trong sáng, chủ thể bay bổng ở góc phải trên",
    spaceVi: "bên trái là trời xanh trống để đặt chữ, đáy ảnh đơn giản vì có dải sóng che",
  },
  "mang-cheo": inFrame({
    light: "Dramatic golden sunset light, deep and earnest",
    lights: ["Low burning sunset behind the subject, near-silhouette", "Glowing amber clouds at dusk with strong rim light"],
    palette: ["burnt orange", "amber gold", "deep umber", "ember red"],
    ideaVi: "ảnh hoàng hôn cam nâu, tương phản mạnh",
  }),
  "khung-bo": inFrame({
    medium: "Classical realist oil painting of a biblical scene",
    finish: "clear storytelling, richly painted drapery and stone, natural anatomy",
    light: "Warm clear daylight, human, compassionate",
    lights: ["Clear midday sun on ancient stone", "Warm late-afternoon light across the street"],
    palette: ["terracotta orange", "sand", "olive", "slate blue"],
    avoid: ["photorealism", "modern objects", "borders or frames", "gloomy atmosphere"],
    ideaVi: "tranh sơn dầu tả thực kể lại câu chuyện Kinh Thánh",
  }),
  "vong-cung": inFrame({
    medium: "Cinematic painterly biblical scene, softly realistic",
    light: "Shafts of heavenly light entering a quiet dark space, wonder, grace",
    lights: ["Broad shafts of light falling diagonally from the upper right", "One soft beam of light entering a dim stone room"],
    palette: ["warm ivory light", "smoky grey-blue", "sand", "touch of crimson"],
    ideaVi: "cảnh Kinh Thánh có luồng sáng chiếu xiên vào không gian tối",
  }),
  "luc-giac": inFrame({
    light: "Intimate candle-like glow in the dark, watchful, prayerful",
    lights: ["A single candle flame lighting the subject", "Warm low lamplight with deep soft shadows"],
    palette: ["ember orange", "deep brown", "brick red", "warm ivory"],
    ideaVi: "ảnh cận cảnh ấm, một nguồn sáng nhỏ trong bóng tối",
  }),
  "khoi-dat": inFrame({
    medium: "Monumental sepia-toned photograph, strong silhouettes against a pale sky",
    light: "Pale golden backlight, solemn, monumental",
    lights: ["Flat pale golden sky behind dark figures", "Dusty backlight with soft haze near the ground"],
    palette: ["pale gold", "sepia", "dark umber"],
    space: "Portrait-oriented subject: everything important sits in the central 30% of the width, tall and vertical, against a plain pale golden sky, because the picture will be cropped into a tall frame.",
    ideaVi: "ảnh tông nâu vàng, bóng người và biểu tượng dựng đứng trên nền trời nhạt",
  }),
  "chuyen-sac": {
    ...PHOTO,
    medium: "Clean conceptual still-life photograph of one simple symbolic object",
    light: "Soft bright studio light, tender, sincere",
    lights: ["Soft window light with one gentle shadow", "Bright diffuse light on a white surface"],
    palette: ["white", "soft grey", "rose", "crimson"],
    space: "The LEFT 50% of the frame is plain and empty (it will be covered by a colour gradient); the subject sits on the right on a clean white or pale background.",
    composition: "Main symbolic object in the right 45% of the frame, shown large; hands may appear, no faces",
    ideaVi: "ảnh tĩnh vật ý niệm: một biểu tượng đơn giản trên nền trắng",
    spaceVi: "chủ thể ở bên phải, nửa trái để trống vì sẽ phủ màu chuyển sắc",
  },
};
for (const [id, f] of Object.entries(FRAMES)) OPENING_STYLES[id] = { ...f, layout: "frame", image: FRAME_IMAGES[id] };

// Để tự chọn kiểu theo chủ đề (server/opening-auto.js): suits = mô tả cho AI; keywords / seasons (id trong library/mua-le.yaml)
// dùng khi không có AI; anyPhoto = ảnh có sẵn nào đặt vào cũng đẹp (ảnh nằm trong khung), không cần vẽ riêng.
const MATCH = {
  "minh-hoa-sang": { suits: "tươi sáng, trang trọng; lễ mừng, sự sáng, vinh hiển, Ngôi Lời, ngợi khen", keywords: ["sự sáng", "vinh hiển", "ngợi khen", "ca ngợi", "vui mừng"], seasons: ["phuc-sinh", "giang-sinh"] },
  "hinh-bong-dem": { suits: "tĩnh lặng ban đêm; Giáng Sinh, ngôi sao, trông đợi, bình an trong đêm", keywords: ["ngôi sao", "đêm", "bình an", "trông đợi"], seasons: ["giang-sinh"] },
  "cat-giay": { suits: "ấm áp, thủ công; gia đình, thiếu nhi, tạ ơn, sum họp", keywords: ["gia đình", "con cái", "thiếu nhi", "cha mẹ", "tạ ơn"], seasons: ["ta-on", "tet"] },
  "mau-nuoc": { suits: "nhẹ nhàng, suy gẫm; yên nghỉ, chăn dắt, phục hồi, tươi mới", keywords: ["yên nghỉ", "đấng chăn", "phục hồi", "suy gẫm", "nghỉ ngơi"], seasons: ["nam-moi"] },
  "vet-co": { anyPhoto: true, suits: "gần gũi, hành động; yêu thương, làm việc lành, giúp đỡ, ban cho", keywords: ["việc lành", "yêu thương", "tình yêu", "giúp đỡ", "thương xót"], seasons: [] },
  "dong-que": { suits: "truyền thống, thôn dã; gieo và gặt, mùa màng, người làm chứng, chức vụ trong Kinh Thánh", keywords: ["gieo", "gặt", "mùa gặt", "chứng nhân", "làm chứng", "ruộng"], seasons: ["ta-on"] },
  "troi-song": { anyPhoto: true, suits: "tươi mới, tự do; báp-têm, đời sống mới, Đức Thánh Linh, hy vọng", keywords: ["báp tem", "đời sống mới", "nếp sống mới", "thánh linh", "đổi mới", "tự do", "hy vọng"], seasons: ["ngu-tuan", "bap-tem", "phuc-sinh"] },
  "mang-cheo": { anyPhoto: true, suits: "mạnh, nghiêm túc; tha thứ, hôn nhân, thập tự giá, vượt qua thử thách, chiến đấu", keywords: ["tha thứ", "hôn nhân", "vợ chồng", "thử thách", "thập tự", "chiến thắng"], seasons: ["thuong-kho"] },
  "khung-bo": { anyPhoto: true, suits: "hiện đại, kể chuyện; một câu chuyện Kinh Thánh cụ thể, nhân vật, phép lạ, giảng dạy", keywords: ["phép lạ", "chữa lành", "môn đồ", "sứ đồ", "kỹ năng", "học theo"], seasons: [] },
  "vong-cung": { anyPhoto: true, suits: "trang nhã, đỏ trắng; ơn phước, được chọn, lời hứa, Mùa Vọng và Giáng Sinh, người nữ trong Kinh Thánh", keywords: ["ơn", "phước", "được ơn", "lời hứa", "phụ nữ"], seasons: ["giang-sinh", "tiec-thanh"] },
  "luc-giac": { anyPhoto: true, suits: "tập trung, sâu lắng; cầu nguyện, tỉnh thức, Lời Chúa, đức tin cá nhân", keywords: ["cầu nguyện", "tỉnh thức", "lời chúa", "kinh thánh", "đức tin", "kiên nhẫn"], seasons: [] },
  "khoi-dat": { anyPhoto: true, suits: "trầm, bề thế; phục vụ, hy sinh, Thương Khó, lãnh đạo, chức việc trong Hội Thánh", keywords: ["phục vụ", "hầu việc", "hy sinh", "chấp sự", "trưởng lão", "chức vụ", "lãnh đạo"], seasons: ["thuong-kho"] },
  "chuyen-sac": { anyPhoto: true, suits: "nồng ấm, hiện đại; dâng hiến, tấm lòng, tận hiến, tình yêu của Chúa", keywords: ["dâng hiến", "tấm lòng", "tận hiến", "dâng"], seasons: ["truyen-giang"] },
};
for (const [id, m] of Object.entries(MATCH)) OPENING_STYLES[id].match = m;

const BASE_DESIGNS = ["co-dien", "hien-dai"];
const CREATIVE = "sang-tao";
const DESIGNS = [...BASE_DESIGNS, CREATIVE];

/** kiểu mở đầu của chương trình: { id, ...kiểu } hoặc null nếu không dùng phong cách sáng tạo */
function openingStyleOf(prog, design = prog?.design) {
  if (design !== CREATIVE) return null;
  const id = Object.hasOwn(OPENING_STYLES, prog?.openingStyle || "") ? prog.openingStyle : DEFAULT_OPENING_STYLE;
  return { id, ...OPENING_STYLES[id] };
}
/** bố cục của các slide còn lại */
const baseDesignOf = (prog, design = prog?.design) => openingStyleOf(prog, design)?.base || (design === "hien-dai" ? "hien-dai" : "co-dien");

module.exports = { OPENING_STYLES, DEFAULT_OPENING_STYLE, DESIGNS, CREATIVE, openingStyleOf, baseDesignOf };
