import type { PreparationPort } from "live-module-updates";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";

type Generation = "a" | "b";
type Counters = {
  reads: number;
  writes: number;
  closeCalls: number;
  closed: number;
  finalizers: number;
};
function counters(): Counters {
  return { reads: 0, writes: 0, closeCalls: 0, closed: 0, finalizers: 0 };
}
/** TEST-only observation of real preparation, invocation and native custody close. */
export function createDocumentLiveTestTrace(
  preparation: PreparationPort<readonly [DocumentOperation], DocumentOperationResult>,
) {
  const values = { a: counters(), b: counters() };
  const instrumented: PreparationPort<readonly [DocumentOperation], DocumentOperationResult> = {
    open(context) {
      const closure = context.request.candidate.closureId;
      if (closure !== "test/document/a" && closure !== "test/document/b") {
        throw new Error("The TEST trace cannot observe an unapproved closure.");
      }
      const label: Generation = closure === "test/document/a" ? "a" : "b";
      const owner = preparation.open(context);
      return {
        async prepare() {
          const prepared = await owner.prepare();
          const invoke = prepared.invoke.bind(prepared);
          return {
            invoke: async (bound, operation) => {
              if (operation.kind === "read") {
                values[label].reads++;
              } else {
                values[label].writes++;
              }
              return await invoke(bound, operation);
            },
          };
        },
        async close() {
          values[label].closeCalls++;
          const report = await owner.close();
          if (report.complete && report.settled) {
            values[label].closed++;
          }
          return report;
        },
      };
    },
  };
  return {
    preparation: instrumented,
    finalizedB() {
      values.b.finalizers++;
    },
    snapshot() {
      return Object.freeze({
        a: Object.freeze({ ...values.a }),
        b: Object.freeze({ ...values.b }),
      });
    },
  };
}
