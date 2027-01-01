import { declareModule, implement } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import { scoped, type ScopeControl } from "@get-modular/resources";
import {
  ConfirmedDocumentCapability,
  DocumentViewsCapability,
  documentIdentity,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";

const declaration = declareModule({
  moduleId: `${documentIdentity.namespace}/document-view`,
  implementationId: `${documentIdentity.namespace}/document-view/default`,
  owner: {
    authority: documentIdentity.ownerAuthority,
    path: [...documentIdentity.ownerPath, "document-view"],
  },
  provides: [DocumentViewsCapability.provide()],
  slots: [ConfirmedDocumentCapability.slot("confirmed", required())],
});

async function closeScope(control: ScopeControl): Promise<void> {
  const report = await control.close();
  if (!report.complete) {
    throw new Error("Document view cleanup failed.", { cause: report });
  }
}

function closeSubscription(control: ScopeControl): void {
  void closeScope(control).catch((error: unknown) => {
    console.error("Document view cleanup failed", error);
  });
}

export const confirmedViewEntry = implement<DocumentCapabilities>()(
  declaration,
  async ({ confirmed }, { resources }) => {
    const views = {
      open() {
        const view = resources.child({ name: "view" });
        let closing: Promise<void> | undefined;
        const getSnapshot = () => {
          view.resources.signal.throwIfAborted();
          return confirmed.read(["confirmed"]).values.confirmed;
        };
        return {
          getSnapshot,
          subscribe(listener: () => void) {
            const subscription = view.resources.child({ name: "subscription" });
            try {
              const snapshot = confirmed.read(["confirmed"]);
              confirmed.watch(snapshot, {
                resources: subscription.resources,
                name: "document-view/confirmed",
                onChange: () => {
                  listener();
                  return;
                },
              });
            } catch (error) {
              closeSubscription(subscription.control);
              throw error;
            }
            let stopped = false;
            return () => {
              if (!stopped) {
                stopped = true;
                closeSubscription(subscription.control);
              }
            };
          },
          close() {
            closing ??= closeScope(view.control);
            return closing;
          },
        };
      },
    };
    return { instance: views, capabilities: { [DocumentViewsCapability.id]: views } };
  },
  scoped,
);
