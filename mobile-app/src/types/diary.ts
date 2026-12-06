export type DiaryMood =
  | "happy"
  | "calm"
  | "neutral"
  | "sad"
  | "stressed";

export interface DiaryEntry {
  id: string;
  title: string;
  content: string;
  mood: DiaryMood | null;
  entryDate: string;
  templateId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiaryEntryInput {
  title?: string;
  content: string;
  mood?: DiaryMood | null;
  entryDate: string;
  templateId?: string | null;
}