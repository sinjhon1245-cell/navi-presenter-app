// 단위 시험이 앱과 같은 파일을 불러요: public/core/*.js는 브라우저에서 window.NaviCore를 채우는 그 파일 그대로예요.
// 시험용으로 로직을 따로 복제하지 않아요. 새 파일을 public/core/에 만들면 여기와 index.html(불러오기 줄)에 함께 더해요.
import "../public/core/media.js";
import "../public/core/deck.js";
import "../public/core/slide-match.js";
import "../public/core/mine-sync.js";

export const CORE_FILES = ["media.js", "deck.js", "slide-match.js", "mine-sync.js"];
export const C = globalThis.NaviCore;
