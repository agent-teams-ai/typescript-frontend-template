/** Owns one asynchronous setup attempt, including a result that arrives after teardown. */
export function startDocumentSession<T extends { close(): Promise<void> }>(
  open: () => Promise<T>,
  onReady: (session: T) => void,
  onFailure: (error: unknown) => void,
  onCleanupFailure: (error: unknown) => void,
): () => void {
  let active = true;
  let opened: T | undefined;
  const close = (session: T) => {
    void session.close().catch(onCleanupFailure);
  };
  void open().then(
    (session) => {
      if (!active) {
        close(session);
        return null;
      }
      opened = session;
      onReady(session);
      return null;
    },
    (error: unknown) => {
      if (active) {
        onFailure(error);
      }
      return null;
    },
  );
  return () => {
    if (!active) {
      return;
    }
    active = false;
    if (opened) {
      close(opened);
    }
  };
}
