import { describe, expect, it } from 'vitest';
import { cleanTitle } from './title';

describe('cleanTitle', () => {
  it.each([
    ['Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley - Never Gonna Give You Up'],
    ['PSY - GANGNAM STYLE(강남스타일) M/V', 'PSY - GANGNAM STYLE'],
    ['NƠI NÀY CÓ ANH | OFFICIAL MUSIC VIDEO | SƠN TÙNG M-TP', 'NƠI NÀY CÓ ANH | SƠN TÙNG M-TP'],
    ['Vũ. - Lạ Lùng [Official Lyrics Video]', 'Vũ. - Lạ Lùng'],
    ['Đen - Mang Tiền Về Cho Mẹ ft. Nguyên Thảo (M/V)', 'Đen - Mang Tiền Về Cho Mẹ ft. Nguyên Thảo'],
    ['Chillies - Mascara - Official MV', 'Chillies - Mascara'],
  ])('%s', (raw, expected) => {
    expect(cleanTitle(raw)).toBe(expected);
  });

  it('giữ cụm cho biết bản khác của bài hát', () => {
    for (const title of ['See Tình (Cukak Remix)', 'Creep (Live)', 'Yellow (Acoustic)', 'Work (feat. Drake)']) {
      expect(cleanTitle(title)).toBe(title);
    }
  });

  it('không làm mất tên bài chỉ gồm từ bị lọc, không cắt giữa từ', () => {
    expect(cleanTitle('(Official Video)')).toBe('(Official Video)');
    expect(cleanTitle('강남스타일')).toBe('강남스타일');
    expect(cleanTitle('Video Games')).toBe('Video Games');
    expect(cleanTitle('Radio Video')).toBe('Radio Video');
  });
});
