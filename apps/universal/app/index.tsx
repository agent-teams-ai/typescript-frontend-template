import type { Metadata } from "expo-router/server";
import { DocumentEditor } from "../src/components/DocumentEditor/DocumentEditor";

export function generateMetadata(): Metadata {
  return { title: "Document Studio" };
}
export default function Index() {
  return <DocumentEditor />;
}
