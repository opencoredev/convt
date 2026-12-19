import { $ } from "bun";
import { test } from "bun:test";

test("the original file stays locked until its download links arrive", async () => {
  // Bun shares module mocks across tests. Keep the fake router and DOM out of other suites.
  await $`${process.execPath} ${import.meta.dir + "/../fixtures/cloud-converter.tsx"}`;
});
