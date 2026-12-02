/**
 * Development/reference seed. Idempotent: every row is upserted by a stable
 * unique key (slug / code), so running it repeatedly never duplicates data.
 * Creates NO user accounts.
 */
import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient();

type T = Prisma.QuestTemplateCreateInput;
const quest = (slug: string, title: string, description: string, category: T["category"], defaultXp: number, questType: T["questType"]): T =>
  ({ slug, title, description, category, defaultXp, questType });

const questTemplates: T[] = [
  // Daily
  quest("daily-study-programming", "Study programming for 60 minutes", "One focused hour of code, tutorials or practice projects.", "LEARNING", 30, "DAILY"),
  quest("daily-learn-new-concept", "Learn one new concept", "Pick a topic and write down what you understood.", "LEARNING", 15, "DAILY"),
  quest("daily-practice-drawing", "Practice drawing for 15 minutes", "Sketch, study anatomy or copy a master study.", "CREATIVITY", 15, "DAILY"),
  quest("daily-creative-writing", "Write 200 words", "Story, journal or worldbuilding notes.", "CREATIVITY", 15, "DAILY"),
  quest("daily-read-20", "Read for 20 minutes", "Any book that feeds your mind.", "READING", 20, "DAILY"),
  quest("daily-exercise-20", "Exercise for 20 minutes", "Walk, run, stretch or train.", "HEALTH_FITNESS", 25, "DAILY"),
  quest("daily-drink-water", "Drink 8 glasses of water", "Keep your adventurer hydrated.", "HEALTH_FITNESS", 10, "DAILY"),
  quest("daily-plan-day", "Plan your top 3 tasks", "Choose the three things that matter today.", "PRODUCTIVITY", 10, "DAILY"),
  quest("daily-deep-work", "Complete one deep-work session", "25-50 minutes without distractions.", "PRODUCTIVITY", 25, "DAILY"),
  quest("daily-meditate", "Meditate for 10 minutes", "Quiet your mind and breathe.", "PERSONAL_DEVELOPMENT", 15, "DAILY"),
  quest("daily-gratitude", "Write three gratitudes", "Note three good things from today.", "PERSONAL_DEVELOPMENT", 10, "DAILY"),
  // Weekly
  quest("weekly-finish-chapter", "Finish a book chapter set", "Read at least 3 chapters this week.", "READING", 60, "WEEKLY"),
  quest("weekly-workout-3x", "Work out 3 times", "Three training sessions in one week.", "HEALTH_FITNESS", 80, "WEEKLY"),
  quest("weekly-ship-feature", "Ship a small project milestone", "Finish and share one concrete piece of work.", "LEARNING", 80, "WEEKLY"),
  quest("weekly-finish-artwork", "Finish one artwork", "Complete a piece, however small.", "CREATIVITY", 70, "WEEKLY"),
  quest("weekly-review", "Weekly review", "Reflect on wins, lessons and next week's goals.", "PRODUCTIVITY", 50, "WEEKLY"),
  quest("weekly-digital-detox", "Take a 2-hour digital break", "Step away from screens for a while.", "PERSONAL_DEVELOPMENT", 40, "WEEKLY"),
  // Main
  quest("main-finish-course", "Finish an online course", "Complete a course from first lesson to last.", "LEARNING", 300, "MAIN"),
  quest("main-read-book", "Read a full book", "Finish a book you have been meaning to read.", "READING", 200, "MAIN"),
  quest("main-first-portfolio-piece", "Publish a portfolio piece", "Share your work publicly for the first time.", "CREATIVITY", 250, "MAIN"),
  quest("main-run-5k", "Run a 5K", "Train for and complete a 5-kilometre run.", "HEALTH_FITNESS", 300, "MAIN"),
  quest("main-build-habit-system", "Design your personal system", "Write down your routines and goals for the year.", "PERSONAL_DEVELOPMENT", 150, "MAIN"),
  quest("main-launch-project", "Launch a personal project", "Take an idea all the way to a public release.", "PRODUCTIVITY", 400, "MAIN"),
];

type A = Prisma.AchievementCreateInput;
const achievements: A[] = [
  { code: "first_step", name: "First Step", description: "Complete your first quest.", icon: "footprints", conditionType: "TOTAL_QUESTS_COMPLETED", conditionValue: 1 },
  { code: "early_adventurer", name: "Early Adventurer", description: "Reach level 5.", icon: "compass", conditionType: "LEVEL_REACHED", conditionValue: 5 },
  { code: "consistent_soul", name: "Consistent Soul", description: "Reach a 7-day streak.", icon: "flame", conditionType: "STREAK_DAYS", conditionValue: 7 },
  { code: "quest_hunter", name: "Quest Hunter", description: "Complete 100 quests.", icon: "target", conditionType: "TOTAL_QUESTS_COMPLETED", conditionValue: 100 },
  { code: "knowledge_seeker", name: "Knowledge Seeker", description: "Complete 30 Learning quests.", icon: "book-open", conditionType: "CATEGORY_QUESTS_COMPLETED", conditionValue: 30, conditionCategory: "LEARNING" },
];

type C = Prisma.CosmeticItemCreateInput;
const cosmetics: C[] = [
  { code: "avatar_wanderer", name: "Wanderer", description: "A traveller with a worn cloak.", itemType: "AVATAR", assetPath: "avatars/wanderer.svg", requiredLevel: 1 },
  { code: "avatar_scholar", name: "Scholar", description: "A robed keeper of lore.", itemType: "AVATAR", assetPath: "avatars/scholar.svg", requiredLevel: 3 },
  { code: "avatar_ranger", name: "Ranger", description: "A watchful scout of the wilds.", itemType: "AVATAR", assetPath: "avatars/ranger.svg", requiredLevel: 8 },
  { code: "frame_oak", name: "Oak Frame", description: "A simple carved wooden frame.", itemType: "PROFILE_FRAME", assetPath: "frames/oak.svg", requiredLevel: 2 },
  { code: "frame_gilded", name: "Gilded Frame", description: "A frame traced in gold leaf.", itemType: "PROFILE_FRAME", assetPath: "frames/gilded.svg", requiredLevel: 10 },
  { code: "title_novice", name: "Novice Adventurer", description: "Everyone starts somewhere.", itemType: "TITLE", assetPath: "titles/novice", requiredLevel: 1 },
  { code: "title_pathfinder", name: "Pathfinder", description: "One who keeps walking.", itemType: "TITLE", assetPath: "titles/pathfinder", requiredLevel: 5 },
  { code: "title_guildmaster", name: "Guildmaster", description: "A veteran of many quests.", itemType: "TITLE", assetPath: "titles/guildmaster", requiredLevel: 15 },
  { code: "badge_ember", name: "Ember Badge", description: "A small spark of persistence.", itemType: "BADGE", assetPath: "badges/ember.svg", requiredLevel: 4 },
  { code: "badge_star", name: "Star Badge", description: "A mark of steady progress.", itemType: "BADGE", assetPath: "badges/star.svg", requiredLevel: 12 },
  { code: "deco_candle", name: "Journal Candle", description: "A flickering candle for your journal page.", itemType: "DECORATION", assetPath: "decor/candle.svg", requiredLevel: 6 },
  { code: "deco_rune_border", name: "Rune Border", description: "Faint runes along the page edge.", itemType: "DECORATION", assetPath: "decor/rune-border.svg", requiredLevel: 20 },
];

async function main() {
  for (const { slug, ...rest } of questTemplates) {
    await prisma.questTemplate.upsert({ where: { slug }, create: { slug, ...rest }, update: rest });
  }
  for (const { code, ...rest } of achievements) {
    await prisma.achievement.upsert({ where: { code }, create: { code, ...rest }, update: rest });
  }
  for (const { code, ...rest } of cosmetics) {
    await prisma.cosmeticItem.upsert({ where: { code }, create: { code, ...rest }, update: rest });
  }
  const [q, a, c] = await Promise.all([prisma.questTemplate.count(), prisma.achievement.count(), prisma.cosmeticItem.count()]);
  console.log(`Seed complete: ${q} quest templates, ${a} achievements, ${c} cosmetic items.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
