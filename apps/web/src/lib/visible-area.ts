/** 이보다 많이 가려지면 화면 키보드가 올라온 것으로 본다. 주소창이 접히고 펴지는 높이(약 100px)보다 크게 잡는다. */
const MIN_KEYBOARD_HEIGHT = 150;

export interface VisibleArea {
  /** 실제로 보이는 높이(px). */
  height: number;
  /** 키보드 때문에 화면이 밀려 올라간 거리(px). */
  top: number;
}

/**
 * 키보드가 올라와 있으면 남은 영역을, 아니면 null 을 돌려준다.
 * iOS 는 키보드가 올라와도 100dvh 를 줄이지 않아 입력창이 가려진다.
 * 손가락으로 확대한 동안에도 보이는 높이가 줄어드므로 그때는 건드리지 않는다.
 */
export function keyboardArea(
  layoutHeight: number,
  viewport: { height: number; offsetTop: number; scale: number },
): VisibleArea | null {
  if (viewport.scale > 1.01) return null;
  if (layoutHeight - viewport.height < MIN_KEYBOARD_HEIGHT) return null;
  return {
    height: Math.round(viewport.height),
    top: Math.max(0, Math.round(viewport.offsetTop)),
  };
}
