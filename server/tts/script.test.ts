import { describe, expect, it } from 'vitest';
import { ANONYMOUS_NAME, buildSpeechText } from './script.js';

const read = (text: string) => buildSpeechText(text, 'An').replace('Lời nhắn từ An. ', '');

describe('buildSpeechText', () => {
  it('thêm câu dẫn theo tên người gửi', () => {
    expect(buildSpeechText('Chúc cả team vui', 'An')).toBe('Lời nhắn từ An. Chúc cả team vui.');
    expect(buildSpeechText('Chào nhé!', ANONYMOUS_NAME)).toBe('Một bạn giấu tên nhắn cả team. Chào nhé!');
  });

  it('đổi viết tắt thành chữ đầy đủ, bỏ mặt cười', () => {
    expect(read('Bài này cho ae team BE đang fix bug, cố lên ko sao đâu :))')).toBe(
      'Bài này cho anh em team BE đang fix bug, cố lên không sao đâu.',
    );
    expect(read('Mn làm dc mà, a/e cf vs mình')).toBe('mọi người làm được mà, anh em cà phê với mình.');
  });

  it('không đụng số tiền, tên riêng và chữ nằm trong từ khác', () => {
    expect(read('Góp 500k hoặc 200 k')).toBe('Góp 500k hoặc 200 k.');
    expect(read('Đi DC, đọc kỹ, Kong')).toBe('Đi DC, đọc kỹ, Kong.');
    expect(read('Họp lúc 10:30, chủ đề:Pascal')).toBe('Họp lúc 10:30, chủ đề:Pascal.');
  });

  it('bỏ link, emoji, dấu câu lặp', () => {
    expect(read('Hay quá 🎉🎉!!! xem https://youtu.be/abc <3')).toBe('Hay quá! xem.');
  });

  it('chỉ có emoji thì chỉ đọc câu dẫn', () => {
    expect(buildSpeechText('🎉 :D !!!', 'An')).toBe('Lời nhắn từ An.');
  });
});
