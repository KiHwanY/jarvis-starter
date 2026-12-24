#!/bin/bash
# 이 맥의 Docker 에 운영용 Jarvis 를 띄우고 관리한다. 사용법은 `scripts/prod.sh` 를 인자 없이 실행.
# 설계: docs/stages/stage-deploy.md. 비밀값은 화면과 로그에 출력하지 않는다.
set -euo pipefail

# 셸의 환경변수(개발용 키, fake 설정 등)가 섞이지 않게 빈 환경에서 다시 시작한다.
# JARVIS_* 는 시험용으로 따로 띄울 때만 쓴다.
if [ "${JARVIS_CLEAN_ENV:-}" != 1 ]; then
  if [ "${JARVIS_PROJECT:-jarvis-prod}" != jarvis-prod ] && { [ -z "${JARVIS_HOME:-}" ] || [ -z "${JARVIS_PORT:-}" ]; }; then
    echo "오류: 시험용으로 띄울 때는 JARVIS_HOME 과 JARVIS_PORT 도 정하세요. 운영 폴더를 함께 쓰면 안 됩니다." >&2
    exit 1
  fi
  exec env -i JARVIS_CLEAN_ENV=1 HOME="$HOME" \
    PATH="$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" LANG=en_US.UTF-8 \
    JARVIS_PROJECT="${JARVIS_PROJECT:-jarvis-prod}" JARVIS_PORT="${JARVIS_PORT:-3100}" \
    JARVIS_HOME="${JARVIS_HOME:-$HOME/Library/Application Support/Jarvis}" \
    /bin/bash "$0" "$@"
fi
umask 077

REPO="$(cd "$(dirname "$0")/.." && pwd)"
BACKUPS="$JARVIS_HOME/backups"
RELEASES="$JARVIS_HOME/releases"
KEEP_RELEASES=3
REQUIRED_KEYS="DATABASE_URL LLM_PROVIDER ANTHROPIC_API_KEY WEB_SEARCH_PROVIDER TAVILY_API_KEY STT_PROVIDER TTS_PROVIDER APP_ORIGIN APP_ALLOWED_LOGIN"

say() { printf '%s\n' "$*"; }
die() { printf '오류: %s\n' "$*" >&2; exit 1; }

# --- 상태 ---------------------------------------------------------------
read_state() { cat "$JARVIS_HOME/$1" 2>/dev/null || true; }
write_state() { printf '%s\n' "$2" >"$JARVIS_HOME/$1.tmp" && mv "$JARVIS_HOME/$1.tmp" "$JARVIS_HOME/$1"; }

# compose <커밋> <명령...>: 그 커밋의 구성 파일로 실행한다.
compose() {
  local tag="$1"; shift
  JARVIS_TAG="$tag" docker compose --env-file /dev/null -f "$RELEASES/$tag/compose.prod.yml" "$@"
}
container() {
  docker ps -aq -f "label=com.docker.compose.project=$JARVIS_PROJECT" \
    -f "label=com.docker.compose.service=$1" -f "label=com.docker.compose.oneoff=False" | head -1
}
running_tag() {
  local id; id="$(container app)"
  [ -n "$id" ] || return 0
  docker inspect -f '{{.Config.Image}}' "$id" | sed 's/.*://'
}
app_health() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$JARVIS_PORT/api/health" || true
}

# --- 사전 검사 -----------------------------------------------------------
need_docker() {
  command -v docker >/dev/null || die "docker 명령을 찾지 못했습니다. Docker Desktop 을 설치하세요."
  docker info >/dev/null 2>&1 || die "Docker 가 꺼져 있습니다. Docker Desktop 을 켜고 다시 실행하세요."
}
need_env() {
  local file key value
  for file in prod.env db.env; do
    [ -f "$JARVIS_HOME/$file" ] || die "$file 파일이 없습니다. 먼저 scripts/prod.sh init 을 실행하세요."
    [ "$(stat -f %Lp "$JARVIS_HOME/$file")" = 600 ] || die "$file 의 권한이 600 이 아닙니다. chmod 600 으로 바꾸세요."
  done
  for key in $REQUIRED_KEYS; do
    value="$(sed -n "s/^$key=//p" "$JARVIS_HOME/prod.env" | tail -1)"
    [ -n "$value" ] || die "prod.env 의 $key 가 비어 있습니다."
    case "$value" in
      \"* | \'* | *[[:space:]]) die "prod.env 의 $key 값에서 따옴표와 끝 공백을 빼세요." ;;
    esac
  done
  sed -n 's/^APP_ORIGIN=//p' "$JARVIS_HOME/prod.env" | tail -1 | grep -qE '^https://[a-z0-9.-]+$' ||
    die "prod.env 의 APP_ORIGIN 은 https://이름.example.ts.net 형식이어야 합니다(끝에 / 없이, 소문자)."
}
need_current() {
  CURRENT="$(read_state current)"
  [ -n "$CURRENT" ] || die "아직 배포한 적이 없습니다."
}
# lock [기다릴 초]: 배포·복원·백업이 겹치지 않게 한다. 잡은 프로세스가 죽었으면 넘겨받는다.
# shlock 은 두 번째 확인에서 죽은 잠금을 치우므로 기본으로 4초는 기다린다.
lock() {
  local left="${1:-4}"
  [ -d "$BACKUPS" ] || die "준비가 안 됐습니다. 먼저 scripts/prod.sh init 을 실행하세요."
  until shlock -f "$JARVIS_HOME/lock" -p $$; do
    [ "$left" -gt 0 ] || die "다른 배포나 백업, 복원이 실행 중입니다. 끝난 뒤 다시 실행하세요. 아무것도 실행 중이 아니면 이 파일을 지우세요: $JARVIS_HOME/lock"
    sleep 2
    left=$((left - 2))
  done
  trap 'rm -f "$JARVIS_HOME/lock" "$BACKUPS/.partial-$$"' EXIT
}

# --- 앱 교체 --------------------------------------------------------------
# 60초 안에 healthy 가 되고 실제로 그 커밋의 이미지인지 확인한다. 실패하면 이유를 start.log 에 남긴다.
start_app() {
  local log="$RELEASES/$1/start.log"
  if compose "$1" up -d --no-deps --wait --wait-timeout 60 app >"$log" 2>&1 &&
    [ "$(running_tag)" = "$1" ] && [ "$(app_health)" = 200 ]; then
    return 0
  fi
  compose "$1" logs --no-color --tail 100 app >>"$log" 2>&1 || true
  return 1
}
# 실패한 뒤 원래 판을 다시 켜고, 실제 결과대로 알린다.
recover_app() {
  if start_app "$1"; then
    say "$1 판이 실행 중입니다."
  else
    say "$1 판도 켜지 못해 지금은 앱이 꺼져 있습니다. 로그: $RELEASES/$1/start.log"
  fi
}
up_db() { compose "$1" up -d --wait --wait-timeout 90 db >/dev/null 2>&1; }
start_db() { up_db "$1" || die "DB 를 켜지 못했습니다."; }
migrate() { compose "$1" run --rm --no-deps -T migrate; }

# --- 백업 -----------------------------------------------------------------
prune_backups() { # <종류> <남길 수>. 이 스크립트가 만든 이름만 지운다.
  find "$BACKUPS" -maxdepth 1 -type f -name "$1-[0-9]*.dump" | sort -r | tail -n +"$(($2 + 1))" |
    while IFS= read -r old; do rm -f "$old"; done
}
backup() { # <daily|deploy|restore>. 만든 파일 이름을 BACKUP_FILE 에 넣는다. 정리는 부른 쪽이 성공한 뒤에 한다.
  local db tmp name; db="$(container db)"
  [ -n "$db" ] || die "DB 컨테이너가 없습니다."
  tmp="$BACKUPS/.partial-$$"
  # 끝까지 읽어 봐야 뒷부분이 잘린 파일을 잡는다.
  if ! docker exec "$db" pg_dump -U jarvis -d jarvis -Fc >"$tmp" ||
    ! docker exec -i "$db" pg_restore -f /dev/null <"$tmp"; then
    rm -f "$tmp"
    return 1
  fi
  name="$1-$(date +%Y%m%d-%H%M%S)"
  while [ -e "$BACKUPS/$name.dump" ]; do sleep 1; name="$1-$(date +%Y%m%d-%H%M%S)"; done
  mv "$tmp" "$BACKUPS/$name.dump" || return 1
  BACKUP_FILE="$name.dump"
}

# --- 명령 -----------------------------------------------------------------
cmd_init() {
  need_docker
  mkdir -p "$BACKUPS" "$RELEASES"
  chmod 700 "$JARVIS_HOME"
  if [ -e "$JARVIS_HOME/db.env" ] || [ -e "$JARVIS_HOME/prod.env" ]; then
    say "설정 파일이 이미 있어 그대로 둡니다."
  else
    # 비밀번호를 새로 만들므로, 예전 비밀번호로 만든 볼륨이 남아 있으면 접속할 수 없다.
    ! docker volume inspect "$JARVIS_PROJECT-pgdata" >/dev/null 2>&1 ||
      die "DB 볼륨은 있는데 설정 파일이 없습니다. 예전 db.env 와 prod.env 를 되돌려 놓으세요."
    local password; password="$(openssl rand -hex 24)"
    printf 'POSTGRES_USER=jarvis\nPOSTGRES_DB=jarvis\nPOSTGRES_PASSWORD=%s\n' "$password" >"$JARVIS_HOME/db.env"
    cat >"$JARVIS_HOME/prod.env" <<ENV
# 운영용 설정. 이 파일은 저장소 밖에 있고 나만 읽을 수 있다. 값에 따옴표를 붙이지 않는다.
# 바꾼 뒤에는 scripts/prod.sh deploy <status 의 "배포한 커밋"> 을 다시 실행한다.
DATABASE_URL=postgres://jarvis:$password@db:5432/jarvis

# 직접 채우는 값
ANTHROPIC_API_KEY=
TAVILY_API_KEY=
# 전용망 주소. 예: https://jarvis.example.ts.net (끝에 / 없이)
APP_ORIGIN=
# 접속을 허용할 Tailscale 로그인 이름 1개
APP_ALLOWED_LOGIN=

LLM_PROVIDER=anthropic
LLM_DAILY_REQUEST_LIMIT=200
LLM_DAILY_TOKEN_LIMIT=300000
WEB_SEARCH_PROVIDER=tavily
STT_PROVIDER=off
TTS_PROVIDER=off
EMBEDDING_PROVIDER=off
ENV
    say "설정 파일을 만들었습니다. 빈 값을 채우세요: $JARVIS_HOME/prod.env"
  fi
  docker volume inspect "$JARVIS_PROJECT-pgdata" >/dev/null 2>&1 ||
    docker volume create "$JARVIS_PROJECT-pgdata" >/dev/null
  say "준비가 끝났습니다."
}

build() { # <커밋>. 두 이미지를 함께 만든다. 로그는 파일로 남긴다.
  local tag="$1" dir="$RELEASES/$1" target failed=0 pids=""
  if docker image inspect "$JARVIS_PROJECT-app:$tag" "$JARVIS_PROJECT-migrate:$tag" >/dev/null 2>&1; then
    say "이미 만든 이미지를 씁니다."
    return 0
  fi
  for target in app migrate; do
    docker build --progress=plain --target "$target" -t "$JARVIS_PROJECT-$target:$tag" "$dir" >"$dir/build-$target.log" 2>&1 &
    pids="$pids $!"
  done
  for target in $pids; do wait "$target" || failed=1; done
  [ "$failed" = 0 ]
}

prune_releases() { # 현재·직전 판은 남기고, 최근 것부터 KEEP_RELEASES 개만 둔다.
  local kept=0 tag current previous
  current="$(read_state current)"; previous="$(read_state previous)"
  for tag in "$current" "$previous" $(ls -t "$RELEASES"); do
    [ -n "$tag" ] || continue
    case " ${seen:-} " in *" $tag "*) continue ;; esac
    seen="${seen:-} $tag"
    kept=$((kept + 1))
    [ "$kept" -gt "$KEEP_RELEASES" ] || continue
    case "$tag" in *[!0-9a-f]* | "") continue ;; esac
    docker image rm "$JARVIS_PROJECT-app:$tag" "$JARVIS_PROJECT-migrate:$tag" >/dev/null 2>&1 || true
    rm -rf "${RELEASES:?}/$tag"
  done
}

cmd_deploy() {
  local commit tag previous
  [ $# = 1 ] || die "커밋을 적어 주세요. 예: scripts/prod.sh deploy HEAD"
  need_docker; need_env
  commit="$(git -C "$REPO" rev-parse --verify --quiet "$1^{commit}")" || die "커밋을 찾지 못했습니다: $1"
  tag="$(printf %.12s "$commit")"
  lock
  previous="$(read_state current)"
  say "배포: $tag (지금: ${previous:-없음})"

  if [ ! -f "$RELEASES/$tag/compose.prod.yml" ]; then
    # 도중에 끊긴 폴더를 완성된 것으로 보지 않게 임시 이름으로 풀고 바꾼다.
    rm -rf "${RELEASES:?}/$tag" "${RELEASES:?}/.partial"
    (umask 022 && mkdir -p "$RELEASES/.partial")
    # 이미지 안의 일반 사용자가 읽을 수 있어야 한다. 바깥 폴더가 700 이라 맥의 다른 사용자는 못 본다.
    git -C "$REPO" archive "$commit" | (umask 022 && tar -x -C "$RELEASES/.partial")
    [ -f "$RELEASES/.partial/compose.prod.yml" ] || die "이 커밋에는 배포 구성이 없습니다."
    mv "$RELEASES/.partial" "$RELEASES/$tag"
  fi

  say "1/4 이미지 만들기"
  build "$tag" || die "이미지를 만들지 못했습니다. DB 와 실행 중인 앱은 그대로입니다. 로그: $RELEASES/$tag/build-*.log"
  say "2/4 DB 백업"
  start_db "${previous:-$tag}"
  backup deploy || die "백업하지 못해 멈췄습니다. 실행 중인 앱은 그대로입니다."
  say "    $BACKUP_FILE"
  say "3/4 DB 구조 맞추기"
  # DB 의 실행 설정이 바뀌었으면 여기서 새 설정으로 다시 켜진다. 안 바뀌었으면 그대로다.
  if ! up_db "$tag"; then
    [ -z "$previous" ] || up_db "$previous" || true
    die "새 설정으로 DB 를 켜지 못했습니다. 앱은 바꾸지 않았습니다. scripts/prod.sh status 로 확인하세요."
  fi
  migrate "$tag" >"$RELEASES/$tag/migrate.log" 2>&1 ||
    die "마이그레이션이 실패해 앱을 바꾸지 않았습니다. 로그: $RELEASES/$tag/migrate.log"
  say "4/4 앱 교체"
  if ! start_app "$tag"; then
    say "새 판이 정상으로 뜨지 않았습니다. 로그: $RELEASES/$tag/start.log"
    if [ -z "$previous" ]; then
      compose "$tag" stop app >/dev/null 2>&1 || true
      die "앱을 껐습니다. 되돌릴 이전 판이 없습니다."
    fi
    [ "$previous" = "$tag" ] || recover_app "$previous"
    die "배포하지 못했습니다."
  fi
  if [ "$previous" != "$tag" ]; then
    [ -z "$previous" ] || write_state previous "$previous"
    write_state current "$tag"
  fi
  prune_releases
  prune_backups deploy 5
  say "배포했습니다: $tag"
}

cmd_rollback() {
  local previous
  need_docker; need_env
  lock; need_current
  previous="$(read_state previous)"
  [ -n "$previous" ] || die "되돌릴 이전 판이 없습니다."
  say "되돌리기: $CURRENT → $previous (DB 구조는 그대로 둡니다)"
  if ! start_app "$previous"; then
    say "이전 판이 뜨지 않았습니다. 로그: $RELEASES/$previous/start.log"
    recover_app "$CURRENT"
    die "되돌리지 못했습니다."
  fi
  write_state current "$previous"
  write_state previous "$CURRENT"
  say "되돌렸습니다: $previous"
}

cmd_backup() {
  need_docker
  lock 600
  backup daily || die "백업하지 못했습니다."
  prune_backups daily 14
  say "백업했습니다: $BACKUPS/$BACKUP_FILE"
}

cmd_restore() {
  local file answer db stamp new counts
  [ $# = 1 ] && [ -f "$1" ] || die "백업 파일을 적어 주세요. 목록: ls '$BACKUPS'"
  file="$1"
  need_docker; need_env; need_current
  say "지금 DB 를 이 백업으로 바꿉니다: $(basename "$file")"
  say "백업한 뒤에 나눈 대화와 저장한 메모는 새 DB 에 없습니다. 지금 DB 는 이름을 바꿔 남겨 둡니다."
  printf '계속하려면 %s 를 입력하세요: ' "$JARVIS_PROJECT"
  IFS= read -r answer || true
  [ "$answer" = "$JARVIS_PROJECT" ] || die "취소했습니다. 바뀐 것은 없습니다."
  lock; need_current
  start_db "$CURRENT"
  db="$(container db)"
  stamp="$(date +%Y%m%d%H%M%S)"
  new="jarvis_new_$stamp"
  sql() { docker exec "$db" psql -U jarvis -d "${2:-postgres}" -v ON_ERROR_STOP=1 -qAtc "$1"; }
  # 지금의 jarvis 를 $1 로, $2 를 jarvis 로 한 번에 바꾼다. 다른 프로그램이 DB 를 쓰고 있으면 둘 다 그대로다.
  swap() { sql "begin; alter database jarvis rename to $1; alter database $2 rename to jarvis; commit"; }

  backup restore || die "지금 DB 를 백업하지 못해 멈췄습니다."
  sql "create database $new"
  if ! docker exec -i "$db" pg_restore -U jarvis -d "$new" --no-owner --exit-on-error <"$file"; then
    sql "drop database $new" || true
    die "백업 파일을 읽지 못했습니다. 지금 DB 는 그대로입니다."
  fi
  if ! counts="$(sql "select '대화 ' || (select count(*) from conversations) || ', 메시지 ' || (select count(*) from messages) || ', 메모 ' || (select count(*) from memos) || ', 기억 ' || (select count(*) from memories)" "$new")"; then
    sql "drop database $new" || true
    die "Jarvis 의 백업이 아닙니다. 지금 DB 는 그대로입니다."
  fi
  say "백업 내용: $counts"

  # 여기부터 Ctrl-C 를 누르면 실행 중인 docker 명령만 끊긴다. 스크립트는 끝까지 진행해 되돌리고 앱을 켠다.
  trap '' INT TERM HUP
  compose "$CURRENT" stop app >/dev/null 2>&1 || true
  # 명령만 끊기고 교체는 끝났을 수 있어 실제 상태를 다시 본다.
  if ! swap "jarvis_old_$stamp" "$new" &&
    [ "$(sql "select count(*) from pg_database where datname = 'jarvis_old_$stamp'")" != 1 ]; then
    sql "drop database $new" || true
    recover_app "$CURRENT"
    die "DB 를 바꾸지 못했습니다. 지금 DB 는 그대로입니다."
  fi
  # 오래된 백업이면 지금 앱에 맞게 구조를 올린다.
  if ! migrate "$CURRENT" >"$RELEASES/$CURRENT/migrate.log" 2>&1 || ! start_app "$CURRENT"; then
    compose "$CURRENT" stop app >/dev/null 2>&1 || true
    # 다시 켜면서 덮어쓰기 전에 원인을 남긴다.
    mv "$RELEASES/$CURRENT/start.log" "$RELEASES/$CURRENT/restore-failed.log" 2>/dev/null || true
    say "원인 로그: $RELEASES/$CURRENT/ 의 migrate.log, restore-failed.log"
    swap "jarvis_failed_$stamp" "jarvis_old_$stamp" ||
      die "앱이 꺼져 있습니다. 원래 데이터는 DB 'jarvis_old_$stamp' 와 백업 $BACKUP_FILE 에 그대로 있습니다."
    recover_app "$CURRENT"
    die "복원한 DB 로 앱이 뜨지 않아 원래 DB 로 되돌렸습니다."
  fi
  prune_backups restore 5
  say "복원했습니다. 이전 DB 는 jarvis_old_$stamp 로 남아 있습니다."
}

cmd_status() {
  need_docker
  local db app; db="$(container db)"; app="$(container app)"
  say "배포한 커밋: $(read_state current)"
  say "실행 중인 커밋: $(running_tag)"
  say "직전 커밋: $(read_state previous)"
  [ -z "$app" ] || say "앱: $(docker inspect -f '{{.State.Status}}' "$app"), 상태 확인 $(app_health)"
  [ -z "$db" ] || say "DB: $(docker inspect -f '{{.State.Status}}' "$db")"
  say "최근 백업: $(find "$BACKUPS" -maxdepth 1 -name '*.dump' -exec basename {} \; | sort -t- -k2 | tail -1)"
}

cmd_start() {
  need_docker; need_env
  lock; need_current
  start_db "$CURRENT"
  start_app "$CURRENT" || die "앱이 정상으로 뜨지 않았습니다. 로그: $RELEASES/$CURRENT/start.log"
  say "켰습니다: $CURRENT"
}
cmd_stop() {
  need_docker
  lock; need_current
  compose "$CURRENT" stop app db >/dev/null 2>&1
  say "껐습니다. 데이터는 그대로 있습니다. 다시 켜기: scripts/prod.sh start"
}
cmd_logs() {
  need_docker; need_current
  compose "$CURRENT" logs --no-color --tail 100 app
}

# 매일 백업을 맥의 예약 작업(LaunchAgent)으로 등록하거나 해제한다. 맥이 자고 있던 시각이면 깨어날 때 실행된다.
unschedule() { # <이름>. 도는 백업이 끝나고 실제로 사라질 때까지 잠시 기다린다.
  local target try
  target="gui/$(id -u)/$1"
  launchctl bootout "$target" >/dev/null 2>&1 || true
  for try in 1 2 3 4 5 6 7 8 9 10; do
    launchctl print "$target" >/dev/null 2>&1 || return 0
    sleep 1
  done
  return 1
}
cmd_schedule() {
  local label="com.$JARVIS_PROJECT.backup" plist
  plist="$HOME/Library/LaunchAgents/$label.plist"
  case "${1:-}" in
    on)
      need_env
      mkdir -p "$HOME/Library/LaunchAgents"
      unschedule "$label" || die "기존 예약을 해제하지 못했습니다. 잠시 뒤 다시 실행하세요."
      rm -f "$plist"
      plutil -create xml1 "$plist"
      plutil -insert Label -string "$label" "$plist"
      plutil -insert ProgramArguments -array "$plist"
      plutil -insert ProgramArguments.0 -string /bin/bash "$plist"
      plutil -insert ProgramArguments.1 -string "$REPO/scripts/prod.sh" "$plist"
      plutil -insert ProgramArguments.2 -string backup "$plist"
      plutil -insert EnvironmentVariables -dictionary "$plist"
      plutil -insert EnvironmentVariables.JARVIS_PROJECT -string "$JARVIS_PROJECT" "$plist"
      plutil -insert EnvironmentVariables.JARVIS_PORT -string "$JARVIS_PORT" "$plist"
      plutil -insert EnvironmentVariables.JARVIS_HOME -string "$JARVIS_HOME" "$plist"
      plutil -insert StartCalendarInterval -dictionary "$plist"
      plutil -insert StartCalendarInterval.Hour -integer 13 "$plist"
      plutil -insert StartCalendarInterval.Minute -integer 0 "$plist"
      plutil -insert StandardOutPath -string "$JARVIS_HOME/backup.log" "$plist"
      plutil -insert StandardErrorPath -string "$JARVIS_HOME/backup.log" "$plist"
      launchctl bootstrap "gui/$(id -u)" "$plist" || { rm -f "$plist"; die "예약하지 못했습니다. 지금은 매일 백업이 등록돼 있지 않습니다."; }
      say "매일 13:00 에 백업합니다. 기록: $JARVIS_HOME/backup.log"
      ;;
    off)
      unschedule "$label" || die "예약을 해제하지 못했습니다. 잠시 뒤 다시 실행하세요."
      rm -f "$plist"
      say "매일 백업을 해제했습니다. 만든 백업은 그대로 있습니다."
      ;;
    *) die "on 또는 off 를 적어 주세요. 예: scripts/prod.sh schedule on" ;;
  esac
}

usage() {
  cat <<'USAGE'
사용법: scripts/prod.sh <명령>
  init              설정 파일과 DB 볼륨 만들기(처음 한 번)
  deploy <커밋>     이미지 만들기 → 백업 → DB 구조 맞추기 → 교체. 실패하면 이전 판 유지
  rollback          직전 판으로 되돌리기(DB 구조는 되돌리지 않음)
  backup            DB 백업(최근 14개 보관)
  restore <파일>    백업으로 DB 바꾸기(지금 DB 는 남겨 둠)
  schedule on|off   매일 13:00 백업 예약 / 해제
  status / logs     상태 / 앱 로그 100줄
  start / stop      켜기 / 끄기(데이터는 그대로)
USAGE
}

command="${1:-}"
[ $# = 0 ] || shift
case "$command" in
  init | deploy | rollback | backup | restore | schedule | status | logs | start | stop) "cmd_$command" "$@" ;;
  *) usage; exit 1 ;;
esac
