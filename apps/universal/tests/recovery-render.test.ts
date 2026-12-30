import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { JSDOM } from "jsdom";
import { act, createElement, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type {
  ConfirmedDocument,
  ConfirmedDocumentViews,
  DocumentApi,
} from "@starter/document-contracts";
import type { useDocumentEditor } from "../src/components/DocumentEditorState/useDocumentEditor.ts";

type Editor = ReturnType<typeof useDocumentEditor>;
type SessionProps = {
  readonly document: DocumentApi;
  readonly views: ConfirmedDocumentViews;
  readonly children?: ReactNode;
};

/** Compile the real TSX under Node and replace only platform controls with DOM controls. */
function registerReactHarness() {
  const reactUrl = JSON.stringify(import.meta.resolve("react"));
  const controls = `import {createElement} from ${reactUrl};
    export const Button = ({label,onPress}) => createElement('button',{onClick:onPress},label);
    export const Text = ({children,testID}) => createElement('span',{'data-testid':testID},children);
    export const YStack = ({children}) => createElement('div',null,children);`;
  const controlsUrl = `data:text/javascript,${encodeURIComponent(controls)}`;
  return registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "tamagui" || specifier === "@agent-teams/ui-tamagui") {
        return { url: controlsUrl, shortCircuit: true };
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

function syntheticDocument() {
  let confirmed: ConfirmedDocument = {
    status: "found",
    document: { title: "Initial", revision: 1 },
  };
  const commands: number[] = [];
  const document: DocumentApi = {
    read: async () => (confirmed.status === "found" ? confirmed : { status: "empty" }),
    rename: async ({ title, expectedRevision }) => {
      commands.push(expectedRevision);
      if (commands.length === 1) {
        return { status: "conflict", actualRevision: 2 };
      }
      confirmed = { status: "found", document: { title, revision: expectedRevision + 1 } };
      return { status: "saved", document: confirmed.document };
    },
  };
  const views: ConfirmedDocumentViews = {
    open: () => ({
      getSnapshot: () => confirmed,
      subscribe: () => () => {},
      close: async () => {},
    }),
  };
  return {
    document,
    views,
    commands,
    setConfirmed(title: string, revision: number) {
      confirmed = { status: "found", document: { title, revision } };
    },
  };
}

async function exerciseChoice(choice: "Use latest" | "Keep editing my draft") {
  const hooks = registerReactHarness();
  try {
    await exerciseRenderedChoice(choice);
  } finally {
    hooks.deregister();
  }
}

async function exerciseRenderedChoice(choice: "Use latest" | "Keep editing my draft") {
  const recoveryPath = new URL(
    "../src/components/DocumentRecovery/DocumentRecovery.tsx",
    import.meta.url,
  ).href;
  const sessionPath = new URL(
    "../src/components/DocumentSession/DocumentSession.tsx",
    import.meta.url,
  ).href;
  const { DocumentRecovery } = (await import(recoveryPath)) as { DocumentRecovery: ComponentType };
  const { DocumentSession, useDocumentSession } = (await import(sessionPath)) as {
    DocumentSession: ComponentType<SessionProps>;
    useDocumentSession: () => Editor;
  };
  const dom = new JSDOM("<!doctype html><div id='root'></div>");
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const container = dom.window.document.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  const source = syntheticDocument();
  let current: Editor | undefined;
  function Probe() {
    current = useDocumentSession();
    return null;
  }
  const editor = () => {
    assert.ok(current);
    return current;
  };
  const button = (label: string) => {
    const found = Array.from(container.querySelectorAll("button")).find(
      (item) => item.textContent === label,
    );
    assert.ok(found, `Missing ${label} button`);
    return found;
  };
  try {
    await act(async () => {
      root.render(
        createElement(
          DocumentSession,
          { document: source.document, views: source.views },
          createElement(Probe),
          createElement(DocumentRecovery),
        ),
      );
    });
    await act(async () => {
      editor().setTitle("My draft");
    });
    source.setConfirmed("First", 2);
    await act(async () => {
      await editor().save();
    });
    await act(async () => {
      await editor().review();
    });
    const latest = container.querySelector('[data-testid="latest-document"]');
    assert.ok(latest);
    assert.equal(latest.textContent, "Latest: First (revision 2)");
    source.setConfirmed("Unseen", 3); // No watcher delivery or React render before the click.
    await act(async () => {
      button(choice).click();
    });
    assert.equal(editor().phase, "review");
    assert.equal(editor().title, "My draft");
    const changed = container.querySelector('[data-testid="latest-document"]');
    assert.ok(changed);
    assert.equal(changed.textContent, "Latest: Unseen (revision 3)");
    assert.match(editor().error, /changed again/u);
    assert.deepEqual(source.commands, [1]);
    await act(async () => {
      button(choice).click();
    });
    assert.equal(editor().phase, "ready");
    assert.equal(editor().title, choice === "Use latest" ? "Unseen" : "My draft");
    if (choice === "Use latest") {
      await act(async () => {
        editor().setTitle("Next draft");
      });
    }
    await act(async () => {
      await editor().save();
    });
    assert.deepEqual(source.commands, [1, 3]);
  } finally {
    await act(async () => {
      root.unmount();
    });
    dom.window.close();
  }
}

for (const choice of ["Use latest", "Keep editing my draft"] as const) {
  void test(`${choice} confirms the revision actually shown by DocumentRecovery`, async () => {
    await exerciseChoice(choice);
  });
}
