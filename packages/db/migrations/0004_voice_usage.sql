CREATE TABLE "voice_usage_daily" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"stt_request_count" integer DEFAULT 0 NOT NULL,
	"stt_seconds" integer DEFAULT 0 NOT NULL,
	"tts_chars" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "voice_usage_daily_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "voice_usage_daily" ADD CONSTRAINT "voice_usage_daily_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;