import { test } from "node:test";
import assert from "node:assert/strict";
import { telegramUserName } from "../../apps/web/lib/content.ts";

test("the Telegram setting accepts the usual ways of writing the address (fictional names)", () => {
  for (const value of ["https://t.me/usta_demo", "http://t.me/usta_demo", "t.me/usta_demo", "https://t.me/usta_demo/",
    "https://telegram.me/usta_demo", "@usta_demo", "usta_demo", "  https://t.me/usta_demo \n"]) {
    assert.equal(telegramUserName(value), "usta_demo", value);
  }
});

test("anything that is not a plain Telegram user name is rejected", () => {
  for (const value of ["", "https://example.com/usta_demo", "https://t.me/usta demo", "https://t.me/+998901234567",
    "javascript:alert(1)", "https://t.me/usta_demo?start=1", "ab"]) {
    assert.equal(telegramUserName(value), "", value);
  }
});
