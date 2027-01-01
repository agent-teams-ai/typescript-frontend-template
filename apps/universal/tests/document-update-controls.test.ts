import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { JSDOM } from "jsdom";
import { act, createElement, Fragment, useLayoutEffect, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import type {
  DocumentUpdatePort,
  DocumentUpdateRecovery,
} from "../src/components/DocumentUpdateControls/documentUpdatePort.ts";

const asModule = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
function registerControlsHarness() {
  const react = JSON.stringify(import.meta.resolve("react"));
  const ui = asModule(
    `import {createElement} from ${react}; export const Button=({label,onPress,disabled})=>createElement('button',{onClick:onPress,disabled},label);`,
  );
  const tamagui = asModule(
    `import {createElement} from ${react}; export const Text=({children,testID})=>createElement('span',{'data-testid':testID},children);`,
  );
  return registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@agent-teams/ui-tamagui") {
        return { url: ui, shortCircuit: true };
      }
      if (specifier === "tamagui") {
        return { url: tamagui, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.startsWith("file:") && url.endsWith(".tsx")) {
        return {
          format: "module",
          source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
            loader: "tsx",
            jsx: "automatic",
            format: "esm",
          }).code,
          shortCircuit: true,
        };
      }
      return next(url, context);
    },
  });
}

async function assertDisabledMode(
  root: ReturnType<typeof createRoot>,
  target: HTMLElement,
  Controls: ComponentType<{ updates: DocumentUpdatePort }>,
  updates: DocumentUpdatePort,
) {
  await act(async () => {
    root.render(
      createElement(
        Fragment,
        null,
        createElement(Controls, { key: "second", updates: { ...updates, mode: "disabled" } }),
      ),
    );
  });
  assert.match(target.textContent, /live replacement is disabled/iu);
  assert.equal(target.querySelectorAll("button").length, 0);
}
void test("reconciliation refreshes the active generation only for a committed outcome", async () => {
  const hooks = registerControlsHarness();
  const dom = new JSDOM("<!doctype html><div id='root'></div>");
  const keys = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"] as const;
  const previous = keys.map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
  }));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { DocumentUpdateControls } =
    (await import("../src/components/DocumentUpdateControls/DocumentUpdateControls.tsx")) as {
      DocumentUpdateControls: ComponentType<{ updates: DocumentUpdatePort }>;
    };
  const container = dom.window.document.getElementById("root");
  assert.ok(container);
  const target = container;
  const root = createRoot(container);
  let current = "product/document/initial-v1";
  const committed: DocumentUpdateRecovery = {
    status: "reconciled",
    publication: "committed",
    outstandingHolds: 0,
    current: "product/document/update-v2",
  };
  let delayReconcile = false;
  let resolveLate!: (result: DocumentUpdateRecovery) => void;
  const late = new Promise<DocumentUpdateRecovery>((resolve) => {
    resolveLate = resolve;
  });
  const updates: DocumentUpdatePort = {
    mode: "enabled",
    current: () => current,
    start: () => ({ status: "started", attemptId: "original" }),
    observe: async () => ({ status: "unknown" }),
    reconcile: async () => {
      if (delayReconcile) {
        return await late;
      }
      current = "product/document/update-v2";
      return committed;
    },
    retryCleanup: async () => ({ status: "unavailable" }),
  };
  try {
    await act(async () => {
      root.render(createElement(DocumentUpdateControls, { key: "first", updates }));
    });
    const buttons = container.querySelectorAll("button");
    assert.equal(buttons.length, 4);
    await act(async () => {
      buttons[0]?.click();
    });
    assert.match(container.textContent, /outcome unknown/iu);
    await act(async () => {
      buttons[2]?.click();
    });
    assert.equal(
      container.querySelector('[data-testid="document-update-current"]')?.textContent,
      "product/document/update-v2",
    );
    delayReconcile = true;
    await act(async () => {
      buttons[0]?.click();
    });
    const nextUpdates: DocumentUpdatePort = {
      mode: "enabled",
      current: () => "new-host/generation",
      start: () => ({ status: "refused", reason: "host-closed" }),
      observe: async () => ({ status: "unavailable" }),
      reconcile: async () => ({ status: "unavailable" }),
      retryCleanup: async () => ({ status: "unavailable" }),
    };
    let duringCommit:
      | {
          current: string | null | undefined;
          attempt: string | null | undefined;
          disabled: boolean | undefined;
        }
      | undefined;
    function CommitProbe() {
      useLayoutEffect(() => {
        duringCommit = {
          current: target.querySelector('[data-testid="document-update-current"]')?.textContent,
          attempt: target.querySelector('[data-testid="document-update-attempt"]')?.textContent,
          disabled: target.querySelectorAll("button")[2]?.disabled,
        };
      }, []);
      return null;
    }
    act(() => {
      buttons[2]?.click();
      root.render(
        createElement(
          Fragment,
          null,
          createElement(DocumentUpdateControls, { key: "second", updates: nextUpdates }),
          createElement(CommitProbe),
        ),
      );
    });
    assert.deepEqual(duringCommit, { current: "new-host/generation", attempt: "", disabled: true });
    assert.equal(
      container.querySelector('[data-testid="document-update-current"]')?.textContent,
      "new-host/generation",
    );
    assert.equal(
      container.querySelector('[data-testid="document-update-attempt"]')?.textContent,
      "",
    );
    assert.equal(container.querySelectorAll("button")[2]?.disabled, true);
    await act(async () => {
      resolveLate(committed);
      await late;
    });
    assert.equal(
      container.querySelector('[data-testid="document-update-current"]')?.textContent,
      "new-host/generation",
    );
    assert.equal(
      container.querySelector('[data-testid="document-update-status"]')?.textContent,
      "No update requested.",
    );
    await assertDisabledMode(root, container, DocumentUpdateControls, nextUpdates);
  } finally {
    await act(async () => {
      root.unmount();
    });
    hooks.deregister();
    dom.window.close();
    for (const item of previous) {
      if (item.descriptor === undefined) {
        Reflect.deleteProperty(globalThis, item.key);
      } else {
        Object.defineProperty(globalThis, item.key, item.descriptor);
      }
    }
  }
});
