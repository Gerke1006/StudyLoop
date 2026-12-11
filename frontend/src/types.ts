export type DocKind = "exam" | "material";
export type CourseSummary = {
  id: string;
  title: string;
  conceptCount: number;
  documentCount: number;
  isDemo: boolean;
};
export type Source = { documentId: string; filename: string; text: string };
export type Concept = {
  id: string;
  name: string;
  parentId: string | null;
  summary: string;
  rating: number | null;
  examCount: number;
  questionCount: number;
  sources: Source[];
};
export type Relation = {
  id: string;
  source: string;
  target: string;
  explanation: string;
};
export type Material = {
  id: string;
  name: string;
  kind: DocKind;
  status: "queued" | "processing" | "ready" | "error";
  error?: string;
};
export type Question = {
  id: string;
  documentId: string;
  text: string;
  conceptIds: string[];
};
export type Course = {
  id: string;
  title: string;
  isDemo: boolean;
  documents: Material[];
  concepts: Concept[];
  relations: Relation[];
  questions: Question[];
};
export type Tab = "graph" | "concepts" | "materials";
export type Mutate = (
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
) => Promise<boolean>;
