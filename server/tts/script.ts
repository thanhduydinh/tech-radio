import type { SongDTO } from '../../shared/types.js';

export const ANONYMOUS_NAME: SongDTO['requesterName'] = 'Ẩn danh';

const LINK = /(?:https?:\/\/|www\.)\S+/gi;
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]+/gu;
const SMILEY = /(?:[:=;]['-]?[)(DPpOo3*|]+|\^_*\^+|<3+)(?![\p{L}\p{N}])/gu;

// Viết tắt hay gặp khi nhắn tin. Từ nhiều nghĩa (bn, cv…) để nguyên, đọc sai nghĩa còn tệ hơn đọc tắt
const SHORT_WORDS: Record<string, string> = {
  'a/e': 'anh em',
  ae: 'anh em',
  'a/c': 'anh chị',
  ko: 'không',
  kg: 'không',
  hok: 'không',
  k: 'không',
  dc: 'được',
  đc: 'được',
  mn: 'mọi người',
  mng: 'mọi người',
  vs: 'với',
  cf: 'cà phê',
  ny: 'người yêu',
  cty: 'công ty',
  hnay: 'hôm nay',
  cmsn: 'chúc mừng sinh nhật',
  hpbd: 'chúc mừng sinh nhật',
};
const SHORT = new RegExp(
  `(?<![\\p{L}\\p{N}/])(?<!\\d\\s?)(${Object.keys(SHORT_WORDS).join('|')})(?![\\p{L}\\p{N}/])`,
  'giu',
);
const KEEP_UPPERCASE = new Set(['DC', 'NY', 'KG']); // viết hoa thì là tên riêng, đơn vị

function normalize(text: string): string {
  return text
    .normalize('NFC')
    .replace(LINK, ' ')
    .replace(EMOJI, ' ')
    .replace(SMILEY, ' ')
    .replace(SHORT, (word) => (KEEP_UPPERCASE.has(word) ? word : SHORT_WORDS[word.toLowerCase()]))
    .replace(/([!?.,])\1+/g, '$1')
    .replace(/\s+([!?.,])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function endSentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

// Chữ đưa cho AI đọc: câu dẫn + lời nhắn đã bỏ link, emoji và viết tắt. Trên trang vẫn hiện nguyên văn.
// Không đọc tên bài: tên tiếng Anh đọc dễ sai và tốn thời gian nhạc dạo.
export function buildSpeechText(text: string, requesterName: string): string {
  const name = requesterName === ANONYMOUS_NAME ? '' : normalize(requesterName);
  const intro = name ? endSentence(`Lời nhắn từ ${name}`) : 'Một bạn giấu tên nhắn cả team.';
  const message = normalize(text);
  // Chỉ còn dấu câu (lời nhắn toàn emoji) thì đọc câu dẫn là đủ
  return /[\p{L}\p{N}]/u.test(message) ? `${intro} ${endSentence(message)}` : intro;
}
