import { expect, type Locator, type Page, test } from "@playwright/test";

/** 페이지 안에서 시험용으로 바꾸거나 기록하는 값. */
interface Probe {
  tracks: MediaStreamTrack[];
  /** 답 재생(blob)의 play() 를 거절한다. */
  blockPlay: boolean;
  /** 답을 끝까지 재생한 횟수. 잠금을 푸는 0.1초 무음은 세지 않는다. */
  finished: number;
  /** 첫 줄(meta)만 주고 멈춘 답을 흉내 낸다. */
  stallChat: boolean;
}
declare global {
  interface Window {
    probe: Probe;
  }
}

interface Counts {
  stt: number;
  tts: number;
}

/** 화면을 열고 요청 수를 센다. */
async function open(page: Page): Promise<Counts> {
  const counts: Counts = { stt: 0, tts: 0 };
  page.on("request", (request) => {
    if (request.url().endsWith("/api/stt")) counts.stt += 1;
    if (request.url().endsWith("/api/tts")) counts.tts += 1;
  });
  await page.addInitScript(() => {
    const probe: Probe = {
      tracks: [],
      blockPlay: false,
      finished: 0,
      stallChat: false,
    };
    window.probe = probe;

    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      probe.tracks.push(...stream.getTracks());
      return stream;
    };

    const play = HTMLMediaElement.prototype.play;
    const seen = new WeakSet<HTMLMediaElement>();
    HTMLMediaElement.prototype.play = function () {
      if (!seen.has(this)) {
        seen.add(this);
        this.addEventListener("ended", () => {
          if (this.duration > 0.3) probe.finished += 1;
        });
      }
      return probe.blockPlay
        ? Promise.reject(new DOMException("", "NotAllowedError"))
        : play.call(this);
    };

    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      if (input !== "/api/chat" || !probe.stallChat) return response;
      const text = await response.text();
      const meta = `${text.split("\n")[0]}\n`;
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(meta));
            init?.signal?.addEventListener("abort", () =>
              controller.error(init.signal?.reason),
            );
          },
        }),
      );
    };
  });
  await page.goto("/chat");
  await expect(mic(page)).toBeEnabled();
  return counts;
}

const mic = (page: Page): Locator =>
  page.getByRole("button", { name: "누르고 말하기" });
const input = (page: Page): Locator => page.getByLabel("메시지");
// next dev 의 "Compiling" 표시도 status 라서 화면 안쪽만 본다.
const status = (page: Page): Locator =>
  page.getByRole("main").getByRole("status");
const userBubble = (page: Page, text: string): Locator =>
  page.getByRole("listitem").filter({ hasText: new RegExp(`^${text}$`) });

/** 버튼을 누르고 말한 뒤 뗀다. 마이크를 처음 여는 데 1초 넘게 걸릴 수 있어 녹음이 시작된 뒤부터 잰다. */
async function hold(page: Page, ms: number): Promise<void> {
  await mic(page).hover();
  await page.mouse.down();
  await expect(status(page)).toContainText("손을 떼면 보내요");
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

async function expectMicrophoneOff(page: Page, count: number): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => window.probe.tracks.map((t) => t.readyState)),
    )
    .toEqual(Array.from({ length: count }, () => "ended"));
}

/** 말한 내용이 전송되고, 답이 나오고, 끝까지 읽는다. */
async function expectSpokenTurn(page: Page, counts: Counts): Promise<void> {
  await expect(status(page)).toHaveText("답을 읽고 있어요");
  await expect(
    page.getByRole("listitem").filter({ hasText: "[도구] 현재 시간" }),
  ).toContainText("완료");
  await expect(page.getByText("가짜 응답(도구 결과)")).toBeVisible();
  await expect(status(page)).toBeEmpty();
  expect(await page.evaluate(() => window.probe.finished)).toBe(1);
  expect(counts).toEqual({ stt: 1, tts: 1 });
  await expectMicrophoneOff(page, 1);
}

test("1. 1초 누르고 떼면 전송하고 답을 끝까지 읽는다(새 대화)", async ({
  page,
}) => {
  const counts = await open(page);
  const tts = page.waitForResponse("**/api/tts");
  await hold(page, 1000);
  expect((await tts).status()).toBe(200);
  await expectSpokenTurn(page, counts);
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
});

test("2. 버튼에 초점을 두고 Space 로도 말할 수 있다", async ({ page }) => {
  const counts = await open(page);
  await mic(page).focus();
  await page.keyboard.down("Space");
  await expect(status(page)).toContainText("손을 떼면 보내요");
  await page.waitForTimeout(1000);
  await page.keyboard.up("Space");
  await expectSpokenTurn(page, counts);
});

test("3. 짧게 누르면 고정되고 다시 누르면 전송한다", async ({ page }) => {
  const counts = await open(page);
  await mic(page).click();
  await expect(status(page)).toContainText("다시 누르면 보내요");
  await page.waitForTimeout(1000);
  expect(counts.stt).toBe(0);
  await mic(page).click();
  await expectSpokenTurn(page, counts);
});

test("4. 녹음 중 Esc 를 누르면 보내지 않고 마이크를 끈다", async ({ page }) => {
  const counts = await open(page);
  await mic(page).click();
  await expect(status(page)).toContainText("듣고 있어요");
  await page.waitForTimeout(1000);
  await page.keyboard.press("Escape");
  await expectMicrophoneOff(page, 1);
  await page.waitForTimeout(500);
  expect(counts.stt).toBe(0);
});

test("5. 마이크 권한이 없으면 안내하고 글로는 쓸 수 있다", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("", "NotAllowedError"));
  });
  await mic(page).click();
  await expect(status(page)).toContainText("마이크 권한이 꺼져 있어요");
  await input(page).fill("안녕");
  await input(page).press("Enter");
  await expect(page.getByRole("button", { name: "듣기" })).toBeEnabled();
});

test("6. 녹음할 수 없는 브라우저면 버튼을 끄고 안내한다", async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "MediaRecorder");
  });
  await page.goto("/chat");
  await expect(status(page)).toContainText(
    "이 브라우저에서는 음성 입력을 쓸 수 없어요",
  );
  await expect(mic(page)).toBeDisabled();
});

test("7. 자동재생이 막히면 안내하고, 누르면 다시 요청하지 않고 재생한다", async ({
  page,
}) => {
  const counts = await open(page);
  await page.evaluate(() => {
    window.probe.blockPlay = true;
  });
  await hold(page, 1000);
  await expect(status(page)).toHaveText(
    "답변이 준비됐어요. 듣기를 눌러 주세요.",
  );
  await page.evaluate(() => {
    window.probe.blockPlay = false;
  });
  await page.getByRole("button", { name: "듣기" }).click();
  await expect(status(page)).toHaveText("답을 읽고 있어요");
  await expect(status(page)).toBeEmpty();
  expect(counts.tts).toBe(1);
});

test("8. 글로 물은 답은 읽지 않고, 듣기를 누르면 읽는다(AC11)", async ({
  page,
}) => {
  const counts = await open(page);
  await input(page).fill("안녕");
  await input(page).press("Enter");
  const listen = page.getByRole("button", { name: "듣기" });
  await expect(listen).toBeVisible();
  await page.waitForTimeout(1000);
  expect(counts.tts).toBe(0);
  await listen.click();
  await expect(status(page)).toHaveText("답을 읽고 있어요");
  await page.getByRole("button", { name: "읽기 중지" }).click();
  await expect(status(page)).toBeEmpty();
  expect(counts.tts).toBe(1);
});

test("9. 쓰던 글은 음성 턴 뒤에도 남는다", async ({ page }) => {
  const counts = await open(page);
  await input(page).fill("쓰던 글");
  await hold(page, 1000);
  await expectSpokenTurn(page, counts);
  await expect(input(page)).toHaveValue("쓰던 글");
});

test("10. 음성 턴을 중지한 뒤 보낸 글이 되살아나지 않는다", async ({
  page,
}) => {
  const counts = await open(page);
  await input(page).fill("보낼 글");
  await page.evaluate(() => {
    window.probe.stallChat = true;
  });
  await hold(page, 1000);
  await page.getByRole("button", { name: "중지", exact: true }).click();
  await expect(input(page)).toHaveValue("보낼 글");
  expect(counts.tts).toBe(0);
  await page.evaluate(() => {
    window.probe.stallChat = false;
  });
  await input(page).press("Enter");
  await expect(userBubble(page, "보낼 글")).toBeVisible();
  await expect(input(page)).toBeEnabled();
  await expect(input(page)).toHaveValue("");
});

test("11. 녹음 중 다른 화면으로 가면 마이크를 끈다", async ({ page }) => {
  const counts = await open(page);
  await mic(page).click();
  await expect(status(page)).toContainText("듣고 있어요");
  await page.getByRole("link", { name: "기억", exact: true }).click();
  await expect(page).toHaveURL(/\/memory$/);
  await expectMicrophoneOff(page, 1);
  expect(counts.stt).toBe(0);
});

test("12. 읽는 중에 누르면 읽기를 멈추고 새로 녹음한다", async ({ page }) => {
  await open(page);
  await hold(page, 1000);
  await expect(status(page)).toHaveText("답을 읽고 있어요");
  await mic(page).click();
  await expect(status(page)).toContainText("듣고 있어요");
  await expect(page.getByRole("button", { name: "읽기 중지" })).toBeHidden();
  await page.keyboard.press("Escape");
  await expectMicrophoneOff(page, 2);
});
