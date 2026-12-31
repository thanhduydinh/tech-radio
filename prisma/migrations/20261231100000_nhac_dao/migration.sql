-- AlterTable
ALTER TABLE "Song" ADD COLUMN     "durationSec" INTEGER,
ADD COLUMN     "readStyle" TEXT,
ADD COLUMN     "vocalStartSec" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "PlayerState" ADD COLUMN     "phase" TEXT,
ADD COLUMN     "positionAt" TIMESTAMP(3),
ADD COLUMN     "positionSec" DOUBLE PRECISION;
