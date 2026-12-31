import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  LIMITS,
  type NextBody,
  type PlayPhase,
  type ProgressBody,
  type ReadStyle,
  type SongDTO,
  type StateDTO,
  type UpdateSongBody,
} from '../../shared/types.js';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { hashIp } from '../lib/auth.js';
import { fetchVocalStart } from '../lib/lyrics.js';
import { fetchOembed, HttpError, parseYoutubeId } from '../lib/youtube.js';
import { DEFAULT_READ_STYLE, synthesize } from '../tts/index.js';
import { ANONYMOUS_NAME, buildSpeechText } from '../tts/script.js';
import { DEFAULT_VOICE_ID, findVoice } from '../tts/voices.js';

// Select tường minh để không kéo cột podcastAudio (Bytes nặng) và ipHash ở các truy vấn danh sách
const SONG_SELECT = {
  id: true,
  youtubeId: true,
  title: true,
  channel: true,
  thumbnailUrl: true,
  requesterName: true,
  podcastText: true,
  voiceId: true,
  podcastMime: true,
  readStyle: true,
  durationSec: true,
  vocalStartSec: true,
  status: true,
  position: true,
  errorReason: true,
  createdAt: true,
  playedAt: true,
  updatedAt: true,
} as const;

type SongRow = Prisma.SongGetPayload<{ select: typeof SONG_SELECT }>;

const readStyleSchema = z.enum(['vui', 'am', 'tin']) satisfies z.ZodType<ReadStyle>;

// Bài vừa lên sóng: chờ máy loa báo vị trí mới
const NO_PROGRESS = { phase: null, positionSec: null, positionAt: null };

const addSongSchema = z.object({
  url: z.string().trim().min(1, 'Link YouTube không được để trống'),
  requesterName: z
    .string()
    .trim()
    .max(LIMITS.requesterName, `Tên người gửi tối đa ${LIMITS.requesterName} ký tự`)
    .optional()
    .transform((name) => name || ANONYMOUS_NAME),
  podcastText: z
    .string()
    .trim()
    .max(LIMITS.podcastText, `Lời nhắn tối đa ${LIMITS.podcastText} ký tự`)
    .optional(),
  voiceId: z.string().trim().min(1).optional(),
  readStyle: readStyleSchema.optional(),
});

const updateSongSchema = z.object({
  requesterName: z
    .string()
    .trim()
    .max(LIMITS.requesterName, `Tên người gửi tối đa ${LIMITS.requesterName} ký tự`)
    .transform((name) => name || ANONYMOUS_NAME)
    .optional(),
  podcastText: z
    .union([
      z.string().trim().max(LIMITS.podcastText, `Lời nhắn tối đa ${LIMITS.podcastText} ký tự`),
      z.null(),
    ])
    .optional(),
  voiceId: z.string().trim().min(1).optional(),
  readStyle: readStyleSchema.optional(),
  vocalStartSec: z
    .number()
    .min(0, 'Giây bắt đầu hát từ 0 đến 120')
    .max(120, 'Giây bắt đầu hát từ 0 đến 120')
    .nullable()
    .optional(),
});

// Đảm bảo có dòng PlayerState (id = 1) rồi KHOÁ nó cho tới hết transaction (SELECT … FOR UPDATE).
// Vì sao: Postgres mặc định READ COMMITTED — 2 transaction chạy song song vẫn cùng đọc được giá trị cũ
// (vd 2 lệnh "Bỏ qua" cùng thấy currentSongId = X) rồi cùng ghi ⇒ lệch dữ liệu. Mọi thao tác GHI đều đi qua
// hàm này ⇒ transaction thứ hai phải chờ cái đầu commit, rồi mới đọc được trạng thái mới nhất.
async function lockState(tx: Prisma.TransactionClient) {
  await tx.playerState.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  await tx.$queryRaw`SELECT id FROM "PlayerState" WHERE id = 1 FOR UPDATE`;
  return tx.playerState.findUniqueOrThrow({ where: { id: 1 } });
}

function toDTO(song: SongRow): SongDTO {
  return {
    id: song.id,
    youtubeId: song.youtubeId,
    title: song.title,
    channel: song.channel,
    thumbnailUrl: song.thumbnailUrl,
    requesterName: song.requesterName,
    podcastText: song.podcastText,
    voiceId: song.voiceId,
    voiceName: song.voiceId ? (findVoice(song.voiceId)?.name ?? null) : null,
    readStyle: song.readStyle as ReadStyle | null,
    durationSec: song.durationSec,
    vocalStartSec: song.vocalStartSec,
    podcastUrl:
      song.podcastMime != null ? `/api/songs/${song.id}/podcast?v=${song.updatedAt.getTime()}` : null,
    status: song.status,
    position: song.position,
    errorReason: song.errorReason,
    createdAt: song.createdAt.toISOString(),
    playedAt: song.playedAt ? song.playedAt.toISOString() : null,
  };
}

// Tính mốc 0h hôm nay theo giờ Việt Nam (UTC+7, không có DST)
function getStartOfTodayVN(now = new Date()): Date {
  const vnOffsetMs = 7 * 60 * 60 * 1000;
  const vnNow = new Date(now.getTime() + vnOffsetMs);
  vnNow.setUTCHours(0, 0, 0, 0);
  return new Date(vnNow.getTime() - vnOffsetMs);
}

export async function getState(): Promise<StateDTO> {
  // Chỉ ĐỌC: route này bị poll liên tục bởi mọi người đang mở trang ⇒ không được ghi DB ở đây.
  // Chưa có dòng PlayerState (DB mới) thì coi như trình phát đang dừng.
  const state = (await prisma.playerState.findUnique({ where: { id: 1 } })) ?? {
    mode: 'STOPPED' as const,
    currentSongId: null,
    startedAt: null,
    ...NO_PROGRESS,
    version: 0,
  };
  const todayStart = getStartOfTodayVN();

  const [current, queue, played] = await Promise.all([
    state.currentSongId != null
      ? prisma.song.findUnique({ where: { id: state.currentSongId }, select: SONG_SELECT })
      : Promise.resolve(null),
    prisma.song.findMany({
      where: { status: 'QUEUED' },
      orderBy: { position: 'asc' },
      select: SONG_SELECT,
    }),
    prisma.song.findMany({
      where: {
        status: { in: ['PLAYED', 'SKIPPED', 'ERROR'] },
        playedAt: { gte: todayStart },
      },
      orderBy: { playedAt: 'desc' },
      take: 50,
      select: SONG_SELECT,
    }),
  ]);

  // Bài đang chờ / đang phát lại thì ẩn khỏi lịch sử (trang chung phát lại bằng cách gửi bài mới, bài cũ vẫn còn trong DB)
  const activeIds = new Set([current, ...queue].map((song) => song?.youtubeId));

  return {
    version: state.version,
    player: {
      mode: state.mode,
      currentSongId: state.currentSongId,
      startedAt: state.startedAt ? state.startedAt.toISOString() : null,
      phase: state.phase as PlayPhase | null,
      positionSec: state.positionSec,
      positionAt: state.positionAt ? state.positionAt.toISOString() : null,
    },
    current: current ? toDTO(current) : null,
    queue: queue.map(toDTO),
    played: played.filter((song) => !activeIds.has(song.youtubeId)).map(toDTO),
  };
}

// Xếp bài (save = tạo mới hoặc cập nhật) vào cuối hàng chờ; máy loa đang chờ bài thì phát luôn. Gọi trong transaction.
async function enqueue(
  tx: Prisma.TransactionClient,
  youtubeId: string,
  save: (slot: { status: 'PLAYING' | 'QUEUED'; position: number }) => Promise<SongRow>,
): Promise<SongRow> {
  const state = await lockState(tx);
  // Kiểm trùng sau khi khoá: 2 người gửi cùng 1 link cùng lúc đều qua được lần kiểm trước đó
  const duplicate = await tx.song.findFirst({
    where: { youtubeId, status: { in: ['QUEUED', 'PLAYING'] } },
    select: { id: true },
  });
  if (duplicate) {
    throw new HttpError(409, 'Bài này đã có trong hàng chờ');
  }
  const agg = await tx.song.aggregate({
    where: { status: 'QUEUED' },
    _max: { position: true },
  });
  const shouldPlayNow = state.mode === 'PLAYING' && state.currentSongId == null;

  const song = await save({
    status: shouldPlayNow ? 'PLAYING' : 'QUEUED',
    position: (agg._max.position ?? 0) + 1,
  });

  await tx.playerState.update({
    where: { id: 1 },
    data: shouldPlayNow
      ? { currentSongId: song.id, startedAt: new Date(), ...NO_PROGRESS, version: { increment: 1 } }
      : { version: { increment: 1 } },
  });

  return song;
}

export async function addSong(body: unknown, ip: string): Promise<SongDTO> {
  const parsed = addSongSchema.parse(body);
  const podcastText = parsed.podcastText && parsed.podcastText.length > 0 ? parsed.podcastText : null;
  const voiceId = podcastText ? (parsed.voiceId ?? DEFAULT_VOICE_ID) : null;

  const youtubeId = parseYoutubeId(parsed.url);
  if (!youtubeId) {
    throw new HttpError(400, 'Link YouTube không hợp lệ');
  }

  const ipHash = hashIp(ip, env.IP_SALT);
  const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
  const recentFromIp = { ipHash, createdAt: { gte: tenMinAgo } };
  const [senderCount, ipCount] = await Promise.all([
    prisma.song.count({
      where: {
        ...recentFromIp,
        requesterName: { equals: parsed.requesterName, mode: 'insensitive' },
      },
    }),
    prisma.song.count({ where: recentFromIp }),
  ]);
  // Không tên thì không biết ai với ai (cả văn phòng chung 1 IP) ⇒ chỉ áp giới hạn theo IP ở dưới
  if (parsed.requesterName !== ANONYMOUS_NAME && senderCount >= LIMITS.songsPerSenderPer10Min) {
    throw new HttpError(429, 'Bạn gửi nhanh quá, thử lại sau ít phút');
  }
  if (ipCount >= LIMITS.songsPerIpPer10Min) {
    throw new HttpError(429, 'Mạng này đang gửi quá nhiều bài, thử lại sau ít phút');
  }

  const duplicate = await prisma.song.findFirst({
    where: { youtubeId, status: { in: ['QUEUED', 'PLAYING'] } },
    select: { id: true },
  });
  if (duplicate) {
    throw new HttpError(409, 'Bài này đã có trong hàng chờ');
  }

  // Gọi mạng (YouTube oEmbed & TTS) NGOÀI transaction để không giữ lock DB lâu khi mạng chậm
  const preview = await fetchOembed(youtubeId);
  const readStyle = podcastText ? (parsed.readStyle ?? DEFAULT_READ_STYLE) : null;
  const [tts, vocalStartSec] =
    podcastText && voiceId && readStyle
      ? await Promise.all([
          synthesize(buildSpeechText(podcastText, parsed.requesterName), voiceId, readStyle),
          fetchVocalStart(preview.title),
        ])
      : [null, null];

  // Dùng $transaction + tăng PlayerState.version để các client polling phát hiện thay đổi đồng bộ
  const created = await prisma.$transaction(async (tx) => {
    return enqueue(tx, youtubeId, (slot) =>
      tx.song.create({
        data: {
          ...slot,
          youtubeId,
          title: preview.title,
          channel: preview.channel,
          thumbnailUrl: preview.thumbnailUrl,
          requesterName: parsed.requesterName,
          podcastText,
          voiceId: tts?.voiceId ?? null,
          podcastAudio: tts ? new Uint8Array(tts.audio) : null,
          podcastMime: tts ? tts.mime : null,
          readStyle,
          vocalStartSec,
          ipHash,
        },
        select: SONG_SELECT,
      }),
    );
  });

  return toDTO(created);
}

// Chuyển chính bài đó từ lịch sử về cuối hàng chờ (giữ nguyên lời nhắn và audio), phát xong lại vào lịch sử
export async function replaySong(id: string): Promise<StateDTO> {
  await prisma.$transaction(async (tx) => {
    const song = await tx.song.findUnique({ where: { id }, select: { youtubeId: true } });
    if (!song) {
      throw new HttpError(404, 'Không tìm thấy bài hát');
    }
    await enqueue(tx, song.youtubeId, (slot) =>
      tx.song.update({
        where: { id },
        data: { ...slot, playedAt: null, errorReason: null },
        select: SONG_SELECT,
      }),
    );
  });

  return getState();
}

export async function getPodcast(id: string): Promise<{ audio: Buffer; mime: string }> {
  const song = await prisma.song.findUnique({
    where: { id },
    select: { podcastAudio: true, podcastMime: true },
  });
  if (!song || !song.podcastAudio || !song.podcastMime) {
    throw new HttpError(404, 'Không tìm thấy audio podcast');
  }
  return {
    audio: Buffer.from(song.podcastAudio),
    mime: song.podcastMime,
  };
}

export async function start(): Promise<StateDTO> {
  await prisma.$transaction(async (tx) => {
    const state = await lockState(tx);
    let currentSongId = state.currentSongId;
    let startedAt = state.startedAt;
    let progress: Prisma.PlayerStateUpdateInput = {};

    if (currentSongId == null) {
      const firstQueued = await tx.song.findFirst({
        where: { status: 'QUEUED' },
        orderBy: { position: 'asc' },
        select: { id: true },
      });
      if (firstQueued) {
        await tx.song.update({
          where: { id: firstQueued.id },
          data: { status: 'PLAYING' },
        });
        currentSongId = firstQueued.id;
        startedAt = new Date();
        progress = NO_PROGRESS;
      }
    } else if (state.mode !== 'PLAYING' && state.positionAt) {
      progress = { positionAt: new Date() }; // phát tiếp từ chỗ đã tạm dừng
    }

    await tx.playerState.update({
      where: { id: 1 },
      data: {
        mode: 'PLAYING',
        currentSongId,
        startedAt,
        ...progress,
        version: { increment: 1 },
      },
    });
  });

  return getState();
}

export async function pause(): Promise<StateDTO> {
  await prisma.$transaction(async (tx) => {
    const state = await lockState(tx);
    const now = new Date();
    // Chốt vị trí lúc tạm dừng để đồng hồ trên trang chung đứng yên đúng chỗ
    const progress =
      state.mode === 'PLAYING' && state.positionSec !== null && state.positionAt
        ? {
            positionSec: state.positionSec + (now.getTime() - state.positionAt.getTime()) / 1000,
            positionAt: now,
          }
        : {};
    await tx.playerState.update({
      where: { id: 1 },
      data: {
        mode: 'PAUSED',
        ...progress,
        version: { increment: 1 },
      },
    });
  });

  return getState();
}

export async function next(body: NextBody): Promise<StateDTO> {
  await prisma.$transaction(async (tx) => {
    const state = await lockState(tx);
    // Chống bấm Next 2 lần hoặc 2 tab admin gửi trùng yêu cầu chuyển bài
    if (state.currentSongId !== body.currentSongId) {
      return;
    }

    const now = new Date();
    await tx.song.update({
      where: { id: state.currentSongId },
      data: {
        status: body.result,
        playedAt: now,
        errorReason: body.result === 'ERROR' ? (body.errorReason ?? 'Lỗi phát') : null,
      },
    });

    const nextQueued = await tx.song.findFirst({
      where: { status: 'QUEUED' },
      orderBy: { position: 'asc' },
      select: { id: true },
    });

    if (nextQueued) {
      await tx.song.update({
        where: { id: nextQueued.id },
        data: { status: 'PLAYING' },
      });
      await tx.playerState.update({
        where: { id: 1 },
        data: {
          currentSongId: nextQueued.id,
          startedAt: now,
          ...NO_PROGRESS,
          version: { increment: 1 },
        },
      });
    } else {
      await tx.playerState.update({
        where: { id: 1 },
        data: {
          currentSongId: null,
          startedAt: null,
          ...NO_PROGRESS,
          version: { increment: 1 },
        },
      });
    }
  });

  return getState();
}

// Máy loa báo đang đọc lời nhắn hay đang phát nhạc, tới giây thứ mấy
export async function reportProgress(body: ProgressBody): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const state = await lockState(tx);
    // Báo muộn của bài vừa hết thì bỏ qua
    if (state.currentSongId !== body.currentSongId) return;

    if (body.durationSec !== null) {
      await tx.song.update({
        where: { id: body.currentSongId },
        data: { durationSec: Math.round(body.durationSec) },
      });
    }
    await tx.playerState.update({
      where: { id: 1 },
      data: {
        phase: body.phase,
        positionSec: body.positionSec,
        positionAt: new Date(),
        version: { increment: 1 },
      },
    });
  });
}

export async function updateSong(id: string, body: UpdateSongBody): Promise<SongDTO> {
  const existing = await prisma.song.findUnique({
    where: { id },
    select: SONG_SELECT,
  });
  if (!existing) {
    throw new HttpError(404, 'Không tìm thấy bài hát');
  }

  const parsed = updateSongSchema.parse(body);

  let nextPodcastText: string | null;
  if (parsed.podcastText === undefined) {
    nextPodcastText = existing.podcastText;
  } else if (parsed.podcastText === null || parsed.podcastText === '') {
    nextPodcastText = null;
  } else {
    nextPodcastText = parsed.podcastText;
  }

  // Bài cũ có thể còn id giọng không còn trong danh sách (Google cũ) ⇒ về giọng mặc định thay vì báo 400
  const nextVoiceId = nextPodcastText
    ? (parsed.voiceId ?? (findVoice(existing.voiceId) ? existing.voiceId : null) ?? DEFAULT_VOICE_ID)
    : null;

  const nextStyle = (parsed.readStyle ?? existing.readStyle ?? DEFAULT_READ_STYLE) as ReadStyle;
  const nextName = parsed.requesterName ?? existing.requesterName;

  const needsSynthesize =
    nextPodcastText != null &&
    (nextPodcastText !== existing.podcastText ||
      nextVoiceId !== existing.voiceId ||
      nextStyle !== (existing.readStyle ?? DEFAULT_READ_STYLE) ||
      nextName !== existing.requesterName || // tên nằm trong câu dẫn
      existing.podcastMime == null);

  // Tổng hợp giọng đọc ngoài transaction để tránh giữ lock DB khi gọi mạng
  const needsVocalStart =
    parsed.vocalStartSec === undefined && nextPodcastText != null && existing.podcastText == null;
  const [tts, foundVocalStart] = await Promise.all([
    needsSynthesize && nextPodcastText && nextVoiceId
      ? synthesize(buildSpeechText(nextPodcastText, nextName), nextVoiceId, nextStyle)
      : null,
    needsVocalStart ? fetchVocalStart(existing.title) : null,
  ]);

  const updated = await prisma.$transaction(async (tx) => {
    await lockState(tx);

    const data: Prisma.SongUpdateInput = {
      requesterName: nextName,
      podcastText: nextPodcastText,
      voiceId: tts?.voiceId ?? nextVoiceId,
      readStyle: nextPodcastText == null ? null : nextStyle,
      vocalStartSec:
        parsed.vocalStartSec !== undefined
          ? parsed.vocalStartSec
          : (existing.vocalStartSec ?? foundVocalStart),
    };

    if (nextPodcastText == null) {
      data.podcastAudio = null;
      data.podcastMime = null;
    } else if (tts) {
      data.podcastAudio = new Uint8Array(tts.audio);
      data.podcastMime = tts.mime;
    }

    const song = await tx.song.update({
      where: { id },
      data,
      select: SONG_SELECT,
    });

    await tx.playerState.update({
      where: { id: 1 },
      data: { version: { increment: 1 } },
    });

    return song;
  });

  return toDTO(updated);
}

export async function deleteSong(id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockState(tx); // khoá TRƯỚC khi đọc status: tránh xoá đúng lúc bài vừa được chuyển sang PLAYING
    const song = await tx.song.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!song) {
      throw new HttpError(404, 'Không tìm thấy bài hát');
    }
    if (song.status === 'PLAYING') {
      throw new HttpError(409, 'Bài đang phát — bấm Bỏ qua trước');
    }

    await tx.song.delete({ where: { id } });
    await tx.playerState.update({
      where: { id: 1 },
      data: { version: { increment: 1 } },
    });
  });
}

export async function reorder(ids: string[]): Promise<StateDTO> {
  await prisma.$transaction(async (tx) => {
    await lockState(tx);
    const queued = await tx.song.findMany({
      where: { status: 'QUEUED' },
      select: { id: true },
    });

    const queuedIds = new Set(queued.map((s) => s.id));
    const uniqueInputIds = new Set(ids);
    if (
      ids.length !== queued.length ||
      uniqueInputIds.size !== queued.length ||
      ids.some((id) => !queuedIds.has(id))
    ) {
      throw new HttpError(400, 'Danh sách đã thay đổi, tải lại trang');
    }

    await Promise.all(
      ids.map((id, index) =>
        tx.song.update({
          where: { id },
          data: { position: index + 1 },
        }),
      ),
    );

    await tx.playerState.update({
      where: { id: 1 },
      data: { version: { increment: 1 } },
    });
  });

  return getState();
}
