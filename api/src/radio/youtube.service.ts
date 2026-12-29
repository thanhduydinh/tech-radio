import {
  BadGatewayException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { logBuoc } from '../common/log-buoc.js';

@Injectable()
export class YoutubeService {
  async fetchOembed(youtubeId: string) {
    const url =
      'https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=' +
      youtubeId;
    logBuoc('YouTube', 'hỏi thông tin video', youtubeId);
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(5000) }); // tối đa 5 giây
    } catch {
      throw new BadGatewayException('Không kết nối được YouTube');
    }
    logBuoc('YouTube', 'trả lời mã', res.status);
    if (res.status === 401 || res.status === 403) {
      throw new UnprocessableEntityException(
        'Video này không cho phát nhúng ngoài YouTube',
      );
    }

    // 400/404: lỗi do video/link của người dùng ⇒ 422
    if (res.status === 400 || res.status === 404) {
      throw new UnprocessableEntityException('Không tìm thấy video');
    }

    // 429, 5xx...: YouTube đang lỗi/quá tải ⇒ 502, người dùng thử lại sau
    if (!res.ok) {
      throw new BadGatewayException('YouTube đang lỗi, vui lòng thử lại sau');
    }

    let data: {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    try {
      data = (await res.json()) as typeof data;
    } catch {
      // YouTube trả về thứ không phải JSON ⇒ lỗi phía cổng ngoài (502), không phải 500
      throw new BadGatewayException('YouTube trả dữ liệu không hợp lệ');
    }

    return {
      youtubeId,
      title: data.title ?? youtubeId,
      channel: data.author_name ?? null,
      thumbnailUrl: data.thumbnail_url ?? null,
    };
  }
}
