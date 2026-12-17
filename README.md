# Jarvis 스타터 키트 사용법

## 1. 설치 위치

이 폴더의 내용을 **프로젝트 루트**에 그대로 복사한다. (숨김 폴더 `.claude/` 포함)

```
my-jarvis/
├─ CLAUDE.md
├─ .claude/agents/architect.md
├─ .claude/agents/reviewer.md
├─ .claude/agents/qa.md
└─ docs/...
```
macOS Finder에서 `.claude` 폴더가 안 보이면 `Cmd + Shift + .` 로 숨김 파일 표시.

## 2. 시작

```bash
cd my-jarvis
git init
claude
```

## 3. 로드 확인

Claude Code 안에서:

```
사용 가능한 서브에이전트 목록 알려줘
```
architect, reviewer, qa가 보이면 성공. 안 보이면 `claude --debug`로 실행해 로그 확인.

## 4. 첫 요청 (복사해서 사용)

```
CLAUDE.md의 작업 방식대로 0단계를 진행해줘.
1) architect 에이전트로 docs/stages/stage-0.md 검토·보완하고 열린 질문을 나한테 물어봐
2) 내가 승인하면 구현
3) reviewer 에이전트로 검수, [차단] 항목은 수정 후 재검수
4) qa 에이전트로 완료 기준 검증
5) 통과하면 커밋하고 결과 요약
```

## 5. 직접 호출하고 싶을 때

- `@agent-reviewer 방금 변경사항 검수해줘`
- `qa 에이전트로 stage-1 완료 기준 다시 테스트해줘`
