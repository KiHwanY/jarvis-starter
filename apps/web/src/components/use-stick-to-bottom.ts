import { type RefObject, useEffect } from "react";
import { shouldStickToBottom } from "../lib/stick-to-bottom";

/** 키보드가 올라와 목록이 줄어들어도 보고 있던 마지막 메시지가 가려지지 않게 한다. 위쪽을 읽는 중이면 그대로 둔다. */
export function useStickToBottom(listRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    const measure = () => ({
      width: list.clientWidth,
      height: list.clientHeight,
    });
    let before = measure();
    const observer = new ResizeObserver(() => {
      const after = measure();
      if (shouldStickToBottom(list, before, after)) {
        list.scrollTop = list.scrollHeight;
      }
      before = after;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [listRef]);
}
