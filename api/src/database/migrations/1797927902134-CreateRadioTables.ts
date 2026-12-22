import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRadioTables1797927902134 implements MigrationInterface {
  name = 'CreateRadioTables1797927902134';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."song_status" AS ENUM('QUEUED', 'PLAYING', 'PLAYED', 'SKIPPED', 'ERROR')`,
    );
    await queryRunner.query(
      `CREATE TABLE "songs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "youtube_id" character varying(11) NOT NULL, "title" character varying(200) NOT NULL, "channel" character varying(120), "thumbnail_url" text, "requester_name" character varying(40) NOT NULL, "podcast_text" character varying(300), "voice_id" character varying(40), "podcast_audio" bytea, "podcast_mime" character varying(20), "status" "public"."song_status" NOT NULL DEFAULT 'QUEUED', "position" integer NOT NULL, "ip_hash" character(32) NOT NULL, "error_reason" character varying(200), "played_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_e504ce8ad2e291d3a1d8f1ea2f4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_041743724d7fea926bd44f1de9" ON "songs"  ("ip_hash", "created_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e75c78e41e0a7d843ec176ad09" ON "songs"  ("status", "position") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."player_mode" AS ENUM('STOPPED', 'PLAYING', 'PAUSED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "player_state" ("id" smallint NOT NULL, "mode" "public"."player_mode" NOT NULL DEFAULT 'STOPPED', "current_song_id" uuid, "started_at" TIMESTAMP WITH TIME ZONE, "version" integer NOT NULL DEFAULT '0', "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_f8e756c943b5772fd6f036e4c68" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "player_state" ADD CONSTRAINT "FK_0af186dcec3eb06cab3f338bf34" FOREIGN KEY ("current_song_id") REFERENCES "songs"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`INSERT INTO "player_state" ("id") VALUES (1)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "player_state" WHERE "id" = 1`);
    await queryRunner.query(
      `ALTER TABLE "player_state" DROP CONSTRAINT "FK_0af186dcec3eb06cab3f338bf34"`,
    );
    await queryRunner.query(`DROP TABLE "player_state"`);
    await queryRunner.query(`DROP TYPE "public"."player_mode"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e75c78e41e0a7d843ec176ad09"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_041743724d7fea926bd44f1de9"`,
    );
    await queryRunner.query(`DROP TABLE "songs"`);
    await queryRunner.query(`DROP TYPE "public"."song_status"`);
  }
}
