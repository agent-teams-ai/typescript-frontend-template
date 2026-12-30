import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { JSDOM } from "jsdom";
import { act, createElement, type ComponentType } from "react";
import { createRoot } from "react-dom/client";

function asModule(source: string): string {
  return `data:text/javascript,${encodeURIComponent(source)}`;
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
    "export const createDocumentApi=(choice)=>globalThis.__documentSessionTestFactory(choice);",
  );
  const policy = asModule(
    "export const documentStartupPolicy={requiresDecision:true,identityLabel:'product',isDefinitelyMissing:()=>false,requestPersistence:()=>globalThis.__requestDocumentPersistence()};",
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
      if (specifier === "../composition/DocumentStartupPolicy") {
        return { url: policy, shortCircuit: true };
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

void test("unknown open disables create in the real layout", async () => {
  const hooks = registerLayoutHarness();
  const dom = new JSDOM("<!doctype html><div id='root'></div>");
  const keys = [
    "window",
    "document",
    "IS_REACT_ACT_ENVIRONMENT",
    "__documentSessionTestFactory",
    "__requestDocumentPersistence",
  ] as const;
  const previous = keys.map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
  }));
  const calls: string[] = [];
  let requestGranted = false;
  let refusal = "unknown";
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    __documentSessionTestFactory: async (choice: string) => {
      calls.push(choice);
      throw Object.assign(new Error(refusal), { code: refusal });
    },
    __requestDocumentPersistence: async () => requestGranted,
  });
  const { default: Layout } = (await import("../app/_layout.tsx")) as { default: ComponentType };
  const container = dom.window.document.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(createElement(Layout));
    });
    const findButton = (label: string) =>
      [...container.querySelectorAll("button")].find((button) => button.textContent === label);
    const open = findButton("Open existing journal");
    assert.ok(open);
    await act(async () => {
      open.click();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    assert.deepEqual(calls, ["open"]);
    const create = findButton("Create local journal");
    assert.ok(create);
    assert.equal(create.disabled, true);
    assert.match(container.textContent, /outcome could not be confirmed/iu);
    refusal = "persistence-required";
    const retryOpen = findButton("Open existing journal");
    assert.ok(retryOpen);
    await act(async () => {
      retryOpen.click();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    const request = findButton("Request persistent storage");
    assert.ok(request);
    await act(async () => {
      request.click();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    assert.match(container.textContent, /did not grant persistent storage/iu);
    assert.equal(findButton("Create local journal")?.disabled, true);
    requestGranted = true;
    await act(async () => {
      request.click();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    assert.match(container.textContent, /persistent storage is available/iu);
    assert.equal(findButton("Create local journal")?.disabled, true);
    assert.deepEqual(calls, ["open", "open"]);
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
