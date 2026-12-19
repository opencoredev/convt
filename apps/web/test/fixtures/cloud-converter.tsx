import { expect, mock, spyOn } from "bun:test";
import { Window } from "happy-dom";
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";

const window = new Window();
const document = window.document;
Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
const download = Promise.withResolvers<Response>();
const requested = Promise.withResolvers<void>();
const settled = Promise.withResolvers<void>();
const job = { id: "job_test", status: "succeeded", attempt: 1 };

const respond = async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.endsWith("/v1/jobs"))
    return Response.json({ job, upload_url: "https://objects.test/input" });
  if (url.endsWith("/input")) return new Response();
  if (url.endsWith("/start")) return Response.json(job);
  if (url.endsWith("/download")) {
    requested.resolve();
    return download.promise;
  }
  throw new Error(`Unexpected request to ${url}`);
};
const fetch = spyOn(globalThis, "fetch").mockImplementation(
  Object.assign(respond, { preconnect: globalThis.fetch.preconnect }),
);

let Converter: ComponentType | undefined;
mock.module("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    ({ component }: { component: ComponentType }) => {
      Converter = component;
      return {
        useLoaderData: () => ({
          used: 0,
          reserved: 0,
          limit: 1e9,
          allowed: true,
          configured: true,
        }),
      };
    },
  useRouter: () => ({ invalidate: settled.resolve }),
}));
mock.module("../../src/server/cloud-fns", () => ({
  fetchCloudAccess: async () => ({}),
  fetchCloudCredential: async () => ({ baseUrl: "https://api.test", token: "test" }),
}));

const root = createRoot(globalThis.document.body);
try {
  await import("../../src/routes/_app/_shell/dashboard/api_.convert");
  if (!Converter) throw new Error("Missing converter route");
  const Page = Converter;
  await act(async () => root.render(<Page />));
  const picker = document.querySelector("input");
  const button = document.querySelector("button");
  if (!picker || !button) throw new Error("Missing conversion controls");
  Object.defineProperty(picker, "files", { value: [new File(["png"], "original.png")] });
  await act(async () => {
    picker.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  expect(button.disabled).toBe(false);
  await act(async () => {
    button.click();
    await requested.promise;
  });
  expect(picker.disabled).toBe(true);
  expect(button.disabled).toBe(true);
  expect(document.querySelector("a[download]")).toBeNull();

  await act(async () => {
    download.resolve(
      Response.json({
        outputs: [{ name: "original.pdf", url: "https://objects.test/original.pdf" }],
      }),
    );
    await settled.promise;
  });
  expect(document.body.textContent).toContain("original.png");
  expect(document.querySelector("a[download]")?.getAttribute("href")).toBe(
    "https://objects.test/original.pdf",
  );
  expect(picker.disabled).toBe(false);
  expect(button.disabled).toBe(false);
} finally {
  await act(async () => root.unmount());
  fetch.mockRestore();
  window.close();
}
