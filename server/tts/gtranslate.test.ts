import { afterEach, describe, expect, it, vi } from 'vitest';
import { googleTranslateSynthesize, splitText } from './gtranslate.js';

describe('splitText', () => {
  it('giữ nguyên câu ngắn, gộp khoảng trắng thừa', () => {
    expect(splitText('  Xin   chào  cả nhà ')).toEqual(['Xin chào cả nhà']);
  });

  it('cắt theo từ, mỗi đoạn ≤ max', () => {
    expect(splitText('một hai ba bốn', 7)).toEqual(['một hai', 'ba bốn']);
  });

  it('từ dài hơn max thì cắt cứng', () => {
    expect(splitText('abcdefgh ij', 3)).toEqual(['abc', 'def', 'gh', 'ij']);
  });

  it('chuỗi rỗng ⇒ không có đoạn nào', () => {
    expect(splitText('   ')).toEqual([]);
  });
});

describe('googleTranslateSynthesize', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gọi mỗi đoạn một lần (tl=vi, idx/total đúng) rồi nối audio', async () => {
    const fetchMock = vi.fn(async (url: URL) => new Response(`[${url.searchParams.get('idx')}]`));
    vi.stubGlobal('fetch', fetchMock);

    const audio = await googleTranslateSynthesize(`${'a'.repeat(150)} ${'b'.repeat(150)}`);

    expect(audio.toString()).toBe('[0][1]');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = fetchMock.mock.calls[0][0];
    expect(first.searchParams.get('tl')).toBe('vi');
    expect(first.searchParams.get('total')).toBe('2');
    expect(first.searchParams.get('q')).toBe('a'.repeat(150));
  });

  it('HTTP lỗi ⇒ HttpError 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(googleTranslateSynthesize('xin chào')).rejects.toMatchObject({ status: 502 });
  });
});
