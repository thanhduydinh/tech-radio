// Tên video YouTube hay kèm "(Official Video) (4K Remaster)", "M/V"… ⇒ bỏ cho gọn khi hiển thị và khi tra lời bài hát
const NOISE = /(?<![\p{L}\p{N}])(official|video|audio|mv|m\/v|lyrics?|visuali[sz]er|remaster(ed)?|4k|hd|hq)(?![\p{L}\p{N}])/iu;
// Cụm cho biết đây là bản khác của bài hát ⇒ giữ lại
const VERSION = /(?<![\p{L}\p{N}])(feat|ft|remix|live|acoustic|cover|ver|version|prod)(?![\p{L}\p{N}])/iu;
const BRACKETS = /[([【]([^()[\]【】]*)[)\]】]/g;
const NOISE_PHRASE =
  '(?:official(?:\\s+(?:music|lyrics?))?(?:\\s+(?:video|audio|mv|m\\/v|visuali[sz]er))?|(?:music|lyrics?)\\s+(?:video|audio)|mv|m\\/v)';
const NOISE_SEGMENT = new RegExp(`^\\s*${NOISE_PHRASE}\\s*$`, 'i');
const NOISE_TAIL = new RegExp(`(?<=[\\s|)\\]-])${NOISE_PHRASE}\\s*$`, 'i');

export function cleanTitle(raw: string): string {
  const cleaned = raw
    .replace(BRACKETS, (group: string, inner: string) => {
      if (VERSION.test(inner)) return group;
      return NOISE.test(inner) || !/[\p{Script=Latin}\d]/u.test(inner) ? ' ' : group;
    })
    .split('|')
    .filter((part) => part.trim() && !NOISE_SEGMENT.test(part))
    .join('|')
    .replace(NOISE_TAIL, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s|–—-]+|[\s|–—-]+$/g, '');
  return cleaned || raw;
}
