export const DIARY_TEMPLATES = [
  { id: "free", label: "Free Writing", purpose: "Express yourself without restrictions.", prompts: [] },
  { id: "daily-reflection", label: "Daily Reflection", purpose: "Reflect on your day and personal growth.", prompts: ["What happened today?", "What did I learn?", "What can I improve tomorrow?"] },
  { id: "gratitude", label: "Gratitude Journal", purpose: "Appreciate positive moments in your life.", prompts: ["What am I grateful for today?", "Who made my day better?", "What small moment made me happy?"] },
  { id: "achievements", label: "Achievements", purpose: "Celebrate your progress and accomplishments.", prompts: ["What did I accomplish today?", "What challenge did I overcome?", "What is my next goal?"] },
  { id: "emotional-reflection", label: "Emotional Reflection", purpose: "Explore your feelings and understand yourself.", prompts: ["How am I feeling?", "What influenced my emotions?", "What do I need right now?"] },
] as const;


export type DiaryTemplateFilter = "all" | typeof DIARY_TEMPLATES[number]["id"];
export function getDiaryTemplate(id: string | null) {
  return DIARY_TEMPLATES.find(item => item.id === (id ?? "free"));
}
