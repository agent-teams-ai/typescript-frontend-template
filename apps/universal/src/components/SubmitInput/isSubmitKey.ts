export interface SubmitKeyEvent {
  readonly key: string;
  readonly keyCode: number;
  readonly isComposing: boolean;
}

/** WebKit ends composition before its Enter keydown and marks that event only with keyCode 229. */
export function isSubmitKey(event: SubmitKeyEvent): boolean {
  return event.key === "Enter" && !event.isComposing && event.keyCode !== 229;
}
