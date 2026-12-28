import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLoginFailures1798443802338 implements MigrationInterface {
  name = 'CreateLoginFailures1798443802338';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "login_failures" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "ip_hash" character(32) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8211e8ec810fd7f976b98ce97a0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ac5ca12651c88c9f45905b2c41" ON "login_failures"  ("ip_hash", "created_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ac5ca12651c88c9f45905b2c41"`,
    );
    await queryRunner.query(`DROP TABLE "login_failures"`);
  }
}
