import {
  BadGatewayException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';

@Injectable()
export class YoutubeService {
  async fetchOembed(youtubeId: string) {
    const url =
      'https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=' +
      youtubeId;
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(5000) }); // tối đa 5 giây
    } catch {
      throw new BadGatewayException('Không kết nối được YouTube');
    }
    if (res.status === 401 || res.status === 403) {
      throw new UnprocessableEntityException(
        'Video này không cho phát nhúng ngoài YouTube',
      );
    }

    if (!res.ok) {
      throw new UnprocessableEntityException('Không tìm thấy video');
    }

    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    return {
      youtubeId,
      title: data.title ?? null,
      channel: data.author_name ?? null,
      thumbnailUrl: data.thumbnail_url ?? null,
    };
  }
}
