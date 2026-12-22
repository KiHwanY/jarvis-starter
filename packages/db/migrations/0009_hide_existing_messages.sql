-- 6단계 이전의 대화는 대부분 개발·테스트 글이라 지난 대화 검색에서 뺀다(Q6). 글은 바뀌지 않는다.
-- 되돌리기: update messages set searchable = true where created_at < '<이 파일을 적용한 시각>'
-- 시각 조건을 빼면 기억을 지우면서 검색에서 뺀 글까지 되살아난다.
UPDATE "messages" SET "searchable" = false;
