import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";

const subscribe = () => () => {};

/** A server cannot know the system scheme, so hydration first repeats the server's answer. */
export function useSystemScheme() {
  const scheme = useColorScheme();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated ? scheme : null;
}
