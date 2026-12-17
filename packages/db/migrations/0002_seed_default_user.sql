-- 1단계 임시 단일 사용자(Q5). packages/db/src/constants.ts 의 DEFAULT_USER_ID 와 같아야 한다.
INSERT INTO "users" ("id") VALUES ('00000000-0000-4000-8000-000000000001') ON CONFLICT ("id") DO NOTHING;
