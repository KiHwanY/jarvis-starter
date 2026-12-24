# 운영 방법

이 맥의 Docker 에서 도는 Jarvis 를 켜고, 고치고, 되살리는 방법. 왜 이렇게 만들었는지는 [stage-deploy.md](stages/stage-deploy.md) 참고.

명령은 모두 저장소 폴더의 터미널에서 실행한다. 설정, 백업, 로그는 `~/Library/Application Support/Jarvis/` 에 있다. **`prod.env` 와 `db.env` 의 내용은 어디에도 붙여 넣지 않는다.**

## 접속

- 주소는 `https://jarvis.<내 tailnet>.ts.net/chat` 이다. 맥, 아이폰, PC 모두 같은 주소를 쓴다. `localhost:3100` 으로는 열리지 않는다.
- 기기에 Tailscale 이 켜져 있고 같은 계정으로 로그인돼 있어야 한다.
- 맥이 켜져 있고, **전원에 꽂혀 있고, 덮여 있지 않아야** 한다. 화면은 꺼지거나 잠겨도 된다.

## 처음 설치

1. **Tailscale**: 맥, 아이폰, PC 에 설치하고 같은 계정으로 로그인한다. 계정에 2단계 인증을 켠다. 관리 화면에서 MagicDNS 와 HTTPS 를 켜고, 맥의 이름을 `jarvis` 로 바꾸고, 맥의 키 만료를 끈다.
2. **설정 파일**: `scripts/prod.sh init` 을 실행한 뒤 `prod.env` 의 빈 값 4개를 채운다.
3. **켜기**: `scripts/prod.sh deploy HEAD`
4. **전용망에 연결**: `/Applications/Tailscale.app/Contents/MacOS/Tailscale serve --bg 3100`. 맥 앱만 설치하면 `tailscale` 이라는 짧은 명령은 없어 전체 경로로 쓴다. 같은 자리의 `funnel` 은 인터넷 전체에 공개하므로 쓰지 않는다. 처음 접속할 때는 인증서를 만드느라 30초 넘게 걸릴 수 있다.
5. **계속 켜 두기**: Docker Desktop 과 Tailscale 의 "로그인할 때 시작"을 켠다. 매일 백업은 `scripts/prod.sh schedule on`.

전원에 꽂았을 때 잠들지 않게 하기(지금 값은 `pmset -g custom` 으로 보고 적어 둔다):

```bash
sudo pmset -c sleep 0
```

## 안 열릴 때

위에서부터 확인한다.

| 보이는 것 | 원인과 할 일 |
| --- | --- |
| 한참 기다리다 연결 실패 | 맥이 자고 있거나 덮여 있음 → 맥을 연다. 기기의 Tailscale 이 꺼져 있음 → 켠다(아이폰은 다른 VPN 을 쓰면 꺼진다) |
| 502 같은 오류 | 앱이 꺼져 있음 → `scripts/prod.sh status`, `scripts/prod.sh start` |
| "이 주소나 계정으로는 열 수 없어요." | 주소가 `prod.env` 의 `APP_ORIGIN` 과 다르거나, 로그인한 계정이 `APP_ALLOWED_LOGIN` 과 다름 |
| "오늘 사용 한도를 모두 사용했어요" | 하루 한도를 다 씀. 다음 날 풀린다. 올리려면 `prod.env` 의 `LLM_DAILY_*` 를 바꾼다 |
| 화면은 열리는데 답이 안 옴 | API 키나 인터넷 문제 → `scripts/prod.sh logs` |
| "Docker 가 꺼져 있습니다" | Docker Desktop 을 켠다. 앱은 저절로 다시 뜬다. `stop` 으로 직접 끈 뒤였다면 `scripts/prod.sh start` |

Docker 를 다시 시작하면 Jarvis 는 저절로 켜지지만, 개발용 DB(`jarvis-starter-db-1`)는 자동으로 켜지지 않는다. 개발할 때는 `bun run db:up` 을 실행한다.

맥을 재부팅하면 **로그인한 뒤에** Docker 와 Tailscale 이 켜진다. 로그인 전에는 접속할 수 없다.

## 업데이트

```bash
scripts/prod.sh deploy HEAD
```

커밋한 내용만 배포된다. 실패하면 이전 판이 계속 돈다. 앱을 바꾸는 몇 초 동안 접속이 끊긴다.

**`prod.env` 를 고쳤을 때**는 `scripts/prod.sh status` 의 "배포한 커밋"으로 다시 배포한다. `HEAD` 를 쓰면 그 사이의 새 커밋까지 함께 올라간다.

```bash
scripts/prod.sh deploy <배포한 커밋>
```

설정이 잘못되면 이전 판도 같은 파일을 읽으므로 되돌아가지 못하고 **앱이 꺼진다**. 고치기 전의 파일을 같은 폴더에 `prod.env.old` 로 복사해 두고, 안 뜨면 값을 바로잡아 다시 실행한다. 끝나면 복사본을 지운다.

## 되돌리기

```bash
scripts/prod.sh rollback
```

코드만 직전 판으로 돌아간다. 대화와 메모, DB 구조는 그대로다. 한 번 더 실행하면 되돌리기 전의 판으로 다시 간다.

## 백업과 복원

- 매일 백업 14개, 배포 전 백업 5개, 복원 전 백업 5개가 `backups/` 에 남는다. 지금 바로 백업: `scripts/prod.sh backup`
- 매일 13시에 Docker 가 꺼져 있거나 앱을 `stop` 으로 꺼 두었으면 그날 백업은 건너뛰고 `backup.log` 에만 남는다. 가끔 `scripts/prod.sh status` 의 "최근 백업" 날짜를 본다. 저장소 폴더를 옮겼으면 `scripts/prod.sh schedule on` 을 다시 실행한다.
- 백업은 이 맥에만 있다. 맥을 잃으면 함께 사라지므로 Time Machine 이나 외장 디스크에 `backups/` 폴더를 포함한다. 백업에는 대화 내용이 그대로 들어 있다.
- 복원하면 그 백업 뒤의 대화와 메모는 화면에서 사라진다. 지금 DB 는 `jarvis_old_<시각>` 이름으로 남는다.

```bash
scripts/prod.sh restore "$HOME/Library/Application Support/Jarvis/backups/<파일 이름>"
```

## 기기나 키를 잃어버렸을 때

- **아이폰이나 PC**: Tailscale 관리 화면의 Machines 에서 그 기기를 제거한다. 바로 접속이 끊긴다. Tailscale 에 로그인하는 계정의 비밀번호도 바꾼다.
- **맥**: 대화, 백업, API 키가 모두 들어 있다. Tailscale 에서 맥을 제거하고, Anthropic 과 Tavily 관리 화면에서 키를 폐기한다. 디스크는 FileVault 로 암호화돼 있다. 새 맥에서는 "처음 설치"를 다시 한 뒤, 따로 보관한 백업 파일로 `scripts/prod.sh restore` 를 한다.
- **API 키가 새어 나갔을 때**: 그 키를 폐기하고 새 키를 `prod.env` 에 넣은 뒤, 업데이트의 "`prod.env` 를 고쳤을 때" 절차대로 다시 배포한다.

## 끄기

| 끌 것 | 명령 |
| --- | --- |
| 잠깐 끄기(다시 켜기는 `start`) | `scripts/prod.sh stop` |
| 다른 기기에서 접속 막기 | `/Applications/Tailscale.app/Contents/MacOS/Tailscale serve reset` (이 맥의 serve 설정을 모두 지움) |
| 매일 백업 | `scripts/prod.sh schedule off` |
| 잠자기 설정 되돌리기 | `sudo pmset -c sleep 1` (바꾸기 전 값) |

모두 꺼도 대화와 백업은 지워지지 않는다. DB 볼륨 `jarvis-prod-pgdata` 를 지우면 되살릴 수 없다.
