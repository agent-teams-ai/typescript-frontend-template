import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { JSDOM } from "jsdom";
import { act, createElement, StrictMode, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import type {
  ConfirmedDocument,
  ConfirmedDocumentViews,
  DocumentApi,
} from "@starter/document-contracts";

type TestSession = {
  readonly document: DocumentApi;
  readonly views: ConfirmedDocumentViews;
  readonly close: () => Promise<void>;
  readonly retryCleanup: () => Promise<void>;
};
const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
function asModule(source: string): string {
  return `data:text/javascript,${encodeURIComponent(source)}`;
}
function deferred<T>() {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: settle };
}

/** Compile the real layout/session; substitute only Expo/Tamagui/theme and the TEST factory. */
function registerLayoutHarness() {
  const reactUrl = JSON.stringify(import.meta.resolve("react"));
  const sessionUrl = JSON.stringify(
    new URL("../src/components/DocumentSession/DocumentSession.tsx", import.meta.url).href,
  );
  const router =
    asModule(`import {createElement} from ${reactUrl}; import {useDocumentSession} from ${sessionUrl};
    export function Stack(){ const s=useDocumentSession();return createElement('div',{'data-testid':'real-session'},s.phase+':'+s.title); }`);
  const ui = asModule(
    `import {createElement} from ${reactUrl}; export const Button=({label,onPress,disabled})=>createElement('button',{onClick:onPress,disabled},label);`,
  );
  const tamagui = asModule(
    `import {createElement,Fragment} from ${reactUrl}; export const Text=({children,testID})=>createElement('span',{'data-testid':testID},children); export const TamaguiProvider=({children})=>createElement(Fragment,null,children); export const createTamagui=()=>({getCSS:()=>''});`,
  );
  const themeConfig = asModule("export const createUiConfig=()=>({settings:{}});");
  const themeStyles = asModule("export const installThemeStyles=()=>false;");
  const statusBar = asModule("export const StatusBar=()=>null;");
  const native = asModule("export const useColorScheme=()=>null;");
  const theme = asModule(
    `import {createElement,Fragment} from ${reactUrl}; export const ThemeProvider=({children})=>createElement(Fragment,null,children);`,
  );
  const factory = asModule(
    "export const createDocumentApi=()=>globalThis.__documentSessionTestFactory();",
  );
  return registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "expo-router") {
        return { url: router, shortCircuit: true };
      }
      if (specifier === "@agent-teams/ui-tamagui") {
        return { url: ui, shortCircuit: true };
      }
      if (specifier === "tamagui") {
        return { url: tamagui, shortCircuit: true };
      }
      if (specifier === "@agent-teams/ui-tamagui/config") {
        return { url: themeConfig, shortCircuit: true };
      }
      if (specifier === "@agent-teams/ui-tamagui/styles") {
        return { url: themeStyles, shortCircuit: true };
      }
      if (specifier === "expo-status-bar") {
        return { url: statusBar, shortCircuit: true };
      }
      if (specifier === "react-native") {
        return { url: native, shortCircuit: true };
      }
      if (specifier === "../src/theme/ThemeProvider/ThemeProvider") {
        return { url: theme, shortCircuit: true };
      }
      if (specifier === "../composition/createDocumentApi") {
        return { url: factory, shortCircuit: true };
      }
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (
          specifier.startsWith(".") &&
          !specifier.endsWith(".ts") &&
          !specifier.endsWith(".tsx")
        ) {
          try {
            return nextResolve(`${specifier}.ts`, context);
          } catch {
            return nextResolve(`${specifier}.tsx`, context);
          }
        }
        throw error;
      }
    },
    load(url, context, nextLoad) {
      if (url.startsWith("file:") && url.endsWith(".tsx")) {
        const source = readFileSync(fileURLToPath(url), "utf8");
        return {
          format: "module",
          source: transformSync(source, { loader: "tsx", jsx: "automatic", format: "esm" }).code,
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });
}

function session(
  title: string,
  close: () => Promise<void>,
  retryCleanup: () => Promise<void>,
): TestSession {
  const confirmed: ConfirmedDocument = Object.freeze({
    status: "found",
    document: Object.freeze({ title, revision: 1 }),
  });
  const document: DocumentApi = {
    read: async () => confirmed,
    rename: async () => ({ status: "unavailable" }),
  };
  const views: ConfirmedDocumentViews = {
    open: () => ({
      getSnapshot: () => confirmed,
      subscribe: () => () => {},
      close: async () => {},
    }),
  };
  return { document, views, close, retryCleanup };
}

void test("real layout retains late cleanup debt across Strict Mode unmount and recovers", async () => {
  const hooks = registerLayoutHarness();
  const dom = new JSDOM("<!doctype html><div id='first'></div><div id='second'></div>");
  const opening = deferred<TestSession>();
  const retry = deferred<void>();
  let opens = 0;
  let closeFirst = 0;
  let closeSecond = 0;
  let retries = 0;
  const globalKeys = [
    "window",
    "document",
    "IS_REACT_ACT_ENVIRONMENT",
    "__documentSessionTestFactory",
  ] as const;
  const previous = globalKeys.map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
  }));
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    __documentSessionTestFactory: () => {
      opens++;
      return opens === 1
        ? opening.promise
        : Promise.resolve(
            session(
              "Recovered",
              async () => {
                closeSecond++;
              },
              async () => {},
            ),
          );
    },
  });
  const { default: Layout } = (await import("../app/_layout.tsx")) as { default: ComponentType };
  const first = dom.window.document.getElementById("first");
  const second = dom.window.document.getElementById("second");
  assert.ok(first);
  assert.ok(second);
  const firstRoot = createRoot(first);
  const secondRoot = createRoot(second);
  try {
    await act(async () => {
      firstRoot.render(createElement(StrictMode, null, createElement(Layout)));
      await turn();
    });
    assert.equal(opens, 1);
    await act(async () => {
      firstRoot.unmount();
      secondRoot.render(createElement(StrictMode, null, createElement(Layout)));
      await turn();
    });
    assert.equal(opens, 1, "the next mount must wait for the late first session");
    await act(async () => {
      opening.resolve(
        session(
          "Late",
          async () => {
            closeFirst++;
            throw new Error("TEST cleanup secret");
          },
          async () => {
            retries++;
            await retry.promise;
          },
        ),
      );
      await turn();
    });
    assert.equal(closeFirst, 1);
    assert.equal(opens, 1, "cleanup debt must block a new open");
    assert.equal(second.innerHTML.includes("TEST cleanup secret"), false);
    const button = second.querySelector("button");
    assert.ok(button);
    assert.equal(button.textContent, "Retry cleanup");
    await act(async () => {
      button.click();
      await turn();
    });
    assert.equal(retries, 1);
    assert.equal(button.disabled, true);
    assert.equal(opens, 1);
    await act(async () => {
      retry.resolve();
      await turn();
    });
    assert.equal(opens, 2);
    assert.equal(
      second.querySelector('[data-testid="real-session"]')?.textContent,
      "ready:Recovered",
    );
  } finally {
    try {
      await act(async () => {
        secondRoot.unmount();
        await turn();
      });
    } finally {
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
    assert.equal(closeSecond, 1);
  }
});
