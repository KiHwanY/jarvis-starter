import { fileURLToPath } from "node:url";
import { defineProject } from "vitest/config";

export default defineProject({
  // tsconfig 의 jsx 는 Next 용 preserve 라 테스트에서는 직접 변환한다.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    // server-only 는 react-server 조건 밖에서 import 하면 throw 한다. 테스트에서는 빈 모듈로 대체.
    alias: {
      "server-only": fileURLToPath(
        new URL("./test/server-only-stub.ts", import.meta.url),
      ),
    },
  },
  test: {
    name: "web",
    environment: "node",
  },
});
