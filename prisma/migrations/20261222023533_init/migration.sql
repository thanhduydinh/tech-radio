-- CreateEnum
CREATE TYPE "SongStatus" AS ENUM ('QUEUED', 'PLAYING', 'PLAYED', 'SKIPPED', 'ERROR');

-- CreateEnum
CREATE TYPE "PlayerMode" AS ENUM ('STOPPED', 'PLAYING', 'PAUSED');

-- CreateTable
CREATE TABLE "Song" (
    "id" TEXT NOT NULL,
    "youtubeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channel" TEXT,
    "thumbnailUrl" TEXT,
    "requesterName" TEXT NOT NULL,
    "podcastText" TEXT,
    "voiceId" TEXT,
    "podcastAudio" BYTEA,
    "podcastMime" TEXT,
    "status" "SongStatus" NOT NULL DEFAULT 'QUEUED',
    "position" INTEGER NOT NULL,
    "ipHash" TEXT NOT NULL,
    "errorReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "playedAt" TIMESTAMP(3),

    CONSTRAINT "Song_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "mode" "PlayerMode" NOT NULL DEFAULT 'STOPPED',
    "currentSongId" TEXT,
    "startedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Song_status_position_idx" ON "Song"("status", "position");

-- CreateIndex
CREATE INDEX "Song_ipHash_createdAt_idx" ON "Song"("ipHash", "createdAt");
