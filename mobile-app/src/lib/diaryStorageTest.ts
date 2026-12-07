import * as Crypto from "expo-crypto";
import { auth } from "./firebase";
import { withSecureDatabase } from "./secureDatabase";

import {
  createDiaryEntry,
  getDiaryEntries,
  getDiaryEntryById,
  updateDiaryEntry,
  deleteDiaryEntry,
  searchDiaryEntries,
  getDiaryEntriesByDate,
  getDiaryEntryCount,
  getFilteredDiaryPage,
} from "./diaryStorage";

import type {
  DiaryEntry,
  DiaryEntryInput,
} from "../types/diary";

export interface DiaryTestResult {
  name: string;
  passed: boolean;
  message: string;
}

export const DIARY_TEST_COUNT = 22;

let testing = false;

function assert(
  condition: unknown,
  message: string
): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function expectRejection(
  operation: () => Promise<unknown>,
  expectedMessage: string
): Promise<void> {
  let rejected = false;

  try {
    await operation();
  } catch (error) {
    rejected =
      error instanceof Error &&
      error.message === expectedMessage;
  }

  assert(
    rejected,
    `Expected rejection: ${expectedMessage}`
  );
}

export async function runDiaryStorageTests():
  Promise<DiaryTestResult[]> {
  if (!__DEV__) {
    throw new Error(
      "Diary tests are available only in development."
    );
  }

  if (testing) {
    throw new Error("Diary tests are already running.");
  }

  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("Please sign in first.");
  }

  testing = true;

  const results: DiaryTestResult[] = [];
  const createdIds = new Set<string>();

  const marker = `DiaryTest-${Crypto.randomUUID()}`;
  const testDate = "2026-01-15";

  let currentTest = "Test Initialization";

  let firstEntry: DiaryEntry | null = null;
  let secondEntry: DiaryEntry | null = null;

  const pass = (name: string, message: string) => {
    results.push({
      name,
      passed: true,
      message,
    });
  };

  const fail = (name: string, message: string) => {
    results.push({
      name,
      passed: false,
      message,
    });
  };

  const createTestEntry = async (
    input: DiaryEntryInput
  ): Promise<DiaryEntry> => {
    const entry = await createDiaryEntry(uid, {
      ...input,
      templateId: marker,
    });

    createdIds.add(entry.id);

    return entry;
  };

  const originalInput: DiaryEntryInput = {
    title: `${marker} First Entry`,
    content: `${marker} My first diary entry.`,
    mood: "happy",
    entryDate: testDate,
  };

  try {
    const initialCount = await getDiaryEntryCount(uid);

    // Test 1: Create diary entry.
    currentTest = "Create Diary Entry";

    firstEntry = await createTestEntry(originalInput);

    assert(
      Boolean(firstEntry.id),
      "Diary entry ID was not generated."
    );

    assert(
      firstEntry.title === originalInput.title &&
      firstEntry.content === originalInput.content &&
      firstEntry.mood === "happy" &&
      firstEntry.entryDate === testDate &&
      firstEntry.templateId === marker,
      "Saved entry does not match input."
    );

    pass(
      currentTest,
      "Diary entry created successfully."
    );

    // Test 2: Read saved entry.
    currentTest = "Read Diary Entry";

    const savedEntry = await getDiaryEntryById(
      uid,
      firstEntry.id
    );

    assert(
      savedEntry?.content === firstEntry.content,
      "Saved diary content could not be retrieved."
    );

    pass(
      currentTest,
      "Saved entry retrieved successfully."
    );

    // Test 3: Multiple entries on the same date.
    currentTest = "Multiple Daily Entries";

    secondEntry = await createTestEntry({
      title: `${marker} Second Entry`,
      content: `${marker} Another entry.`,
      entryDate: testDate,
    });

    const sameDateEntries =
      await getDiaryEntriesByDate(uid, testDate);

    assert(
      sameDateEntries.some(
        (entry) => entry.id === firstEntry?.id
      ) &&
      sameDateEntries.some(
        (entry) => entry.id === secondEntry?.id
      ),
      "Multiple entries on the same date were not preserved."
    );

    pass(
      currentTest,
      "Multiple entries on the same date are supported."
    );

    // Test 4: Optional title and mood.
    currentTest = "Optional Fields";

    const optionalEntry = await createTestEntry({
      content: `${marker} Entry without title or mood.`,
      entryDate: testDate,
    });

    const optionalSaved = await getDiaryEntryById(
      uid,
      optionalEntry.id
    );

    assert(
      optionalSaved?.title === "" &&
      optionalSaved.mood === null,
      "Optional fields were not handled correctly."
    );

    pass(
      currentTest,
      "Title and mood are not mandatory."
    );

    // Test 5: Long diary content.
    currentTest = "Long Diary Content";

    const longContent =
      `${marker}\n` +
      "This is a long diary entry.\n".repeat(2000);

    const longEntry = await createTestEntry({
      content: longContent,
      entryDate: testDate,
    });

    const longSaved = await getDiaryEntryById(
      uid,
      longEntry.id
    );

    assert(
      longSaved?.content === longContent,
      "Long diary content was truncated or changed."
    );

    pass(
      currentTest,
      `${longContent.length} characters preserved correctly.`
    );

    // Test 6: Multilingual content.
    currentTest = "Multilingual Content";

    const multilingualContent = [
      marker,
      "English: Today was a wonderful day.",
      "Telugu: ఈ రోజు చాలా బాగుంది.",
      "Hindi: आज का दिन बहुत अच्छा था।",
      "Tamil: இன்று ஒரு நல்ல நாள்.",
      "Kannada: ಇಂದು ಒಳ್ಳೆಯ ದಿನ.",
      "Malayalam: ഇന്ന് നല്ല ദിവസമായിരുന്നു.",
      "Marathi: आजचा दिवस छान होता.",
      "Bengali: আজকের দিনটি ভালো ছিল।",
      "Spanish: Hoy fue un buen día.",
      "Arabic: كان اليوم جميلاً.",
      "Emoji: 😊 🌸 💜",
    ].join("\n");

    const multilingualEntry = await createTestEntry({
      content: multilingualContent,
      entryDate: testDate,
    });

    const multilingualSaved = await getDiaryEntryById(
      uid,
      multilingualEntry.id
    );

    assert(
      multilingualSaved?.content === multilingualContent,
      "Multilingual content was modified or corrupted."
    );

    pass(
      currentTest,
      "Content in ten languages and emojis preserved."
    );

    // Test 7: Update diary entry.
    currentTest = "Update Diary Entry";

    const updatedEntry = await updateDiaryEntry(
      uid,
      firstEntry.id,
      {
        title: `${marker} Updated Title`,
        content: `${marker} UpdatedContent`,
        mood: "calm",
        entryDate: testDate,
        templateId: marker,
      }
    );

    const updatedSaved = await getDiaryEntryById(
      uid,
      firstEntry.id
    );

    assert(
      updatedSaved?.title === updatedEntry.title &&
      updatedSaved.content === `${marker} UpdatedContent` &&
      updatedSaved.mood === "calm" &&
      updatedSaved.createdAt === firstEntry.createdAt &&
      updatedSaved.updatedAt >= firstEntry.updatedAt,
      "Diary update was not preserved correctly."
    );

    pass(
      currentTest,
      "Diary entry updated successfully."
    );

    // Test 8: Search by title.
    currentTest = "Search by Title";

    const titleResults = await searchDiaryEntries(
      uid,
      `${marker} Updated Title`
    );

    assert(
      titleResults.some(
        (entry) => entry.id === firstEntry?.id
      ),
      "Title search did not return the expected entry."
    );

    pass(
      currentTest,
      "Title search works correctly."
    );

    // Test 9: Search by content.
    currentTest = "Search by Content";

    const contentResults = await searchDiaryEntries(
      uid,
      `${marker} UpdatedContent`
    );

    assert(
      contentResults.some(
        (entry) => entry.id === firstEntry?.id
      ),
      "Content search did not return the expected entry."
    );

    pass(
      currentTest,
      "Content search works correctly."
    );

    // Test 10: Special characters.
    currentTest = "Special Character Handling";

    const specialText =
      `${marker} 100%_done\\path 'quote' "double"`;

    const specialEntry = await createTestEntry({
      content: specialText,
      entryDate: testDate,
    });

    // A similar entry that must not match literal search.
    const decoyEntry = await createTestEntry({
      content:
        `${marker} 100XXdone\\path 'quote' "double"`,
      entryDate: testDate,
    });

    const specialSaved = await getDiaryEntryById(
      uid,
      specialEntry.id
    );

    const specialResults = await searchDiaryEntries(
      uid,
      specialText
    );

    assert(
      specialSaved?.content === specialText,
      "Special characters were not preserved."
    );

    assert(
      specialResults.some(
        (entry) => entry.id === specialEntry.id
      ) &&
      !specialResults.some(
        (entry) => entry.id === decoyEntry.id
      ),
      "Search wildcard escaping failed."
    );

    pass(
      currentTest,
      "Quotes, percent, underscore and backslash handled correctly."
    );

    // Test 11: Date-based history.
    currentTest = "Date-Based History";

    const differentDateEntry = await createTestEntry({
      content: `${marker} Different date.`,
      entryDate: "2026-01-16",
    });

    const history = await getDiaryEntriesByDate(
      uid,
      testDate
    );

    assert(
      history.some(
        (entry) => entry.id === firstEntry?.id
      ) &&
      history.every(
        (entry) => entry.entryDate === testDate
      ) &&
      !history.some(
        (entry) => entry.id === differentDateEntry.id
      ),
      "Date filtering returned incorrect entries."
    );

    pass(
      currentTest,
      "Date-based diary history works correctly."
    );

    // Test 12: Pagination.
    currentTest = "Pagination";

    const firstPage = await getDiaryEntries(uid, 2, 0);
    const secondPage = await getDiaryEntries(uid, 2, 2);
    const combinedPage = await getDiaryEntries(uid, 4, 0);

    assert(
      firstPage.length === 2 &&
      secondPage.length === 2,
      "Pagination returned an incorrect number of entries."
    );

    const pageIds = [
      ...firstPage,
      ...secondPage,
    ].map((entry) => entry.id);

    assert(
      new Set(pageIds).size === 4 &&
      JSON.stringify(pageIds) ===
        JSON.stringify(
          combinedPage.map((entry) => entry.id)
        ),
      "Pagination returned duplicate or inconsistent entries."
    );

    pass(
      currentTest,
      "Pagination returns consistent, non-overlapping pages."
    );

    // Test 13: Entry count.
    currentTest = "Diary Entry Count";

    const currentCount = await getDiaryEntryCount(uid);

    assert(
      currentCount === initialCount + createdIds.size,
      "Diary entry count is incorrect."
    );

    pass(
      currentTest,
      "Diary entry count verified successfully."
    );

    // Test 14: Empty content rejection.
    currentTest = "Empty Content Rejection";

    await expectRejection(
      () =>
        createTestEntry({
          content: "   \n  ",
          entryDate: testDate,
        }),
      "Diary content cannot be empty."
    );

    pass(
      currentTest,
      "Empty diary content is correctly rejected."
    );

    // Test 15: Invalid calendar date.
    currentTest = "Invalid Date Rejection";

    await expectRejection(
      () =>
        createTestEntry({
          content: `${marker} Invalid date.`,
          entryDate: "2026-02-30",
        }),
      "Invalid diary entry date."
    );

    pass(
      currentTest,
      "Invalid calendar dates are rejected."
    );

    // Test 16: Unauthorized user ID.
    currentTest = "Unauthorized UID Rejection";

    await expectRejection(
      () =>
        getDiaryEntries(
          `unauthorized-${Crypto.randomUUID()}`
        ),
      "Invalid or expired user session."
    );

    pass(
      currentTest,
      "Unauthorized database access is rejected."
    );

    // Test 17: Delete selected diary entry.
    currentTest = "Delete Diary Entry";

    await deleteDiaryEntry(uid, secondEntry.id);

    const deletedEntry = await getDiaryEntryById(
      uid,
      secondEntry.id
    );

    const remainingEntry = await getDiaryEntryById(
      uid,
      firstEntry.id
    );

    assert(
      deletedEntry === null &&
      remainingEntry !== null,
      "Diary deletion affected unexpected records."
    );

    createdIds.delete(secondEntry.id);

    pass(
      currentTest,
      "Selected entry deleted without affecting another entry."
    );
    // Tests 18–21: Filter before pagination, search, and counts.
    currentTest = "Template Filtering Beyond First Page";
    const pageMarker = `${marker}-Pagination`;
    const target = await createDiaryEntry(uid, {
      title: `${pageMarker} target`, content: `${pageMarker} gratitude`,
      entryDate: "2026-01-01", templateId: "gratitude",
    });
    for (let i = 0; i < 24; i++) {
      await createDiaryEntry(uid, {
        title: `${pageMarker} ${i}`, content: `${pageMarker} sample`,
        entryDate: "2026-01-02", templateId: "free",
      });
    }
    const page = await getFilteredDiaryPage(uid, pageMarker, "all", 20, 0);
    assert(page.entries.length === 20 && page.matched === 25 &&
      !page.entries.some(e => e.id === target.id), "Incorrect first page.");
    const filtered = await getFilteredDiaryPage(uid, pageMarker, "gratitude", 20, 0);
    assert(filtered.entries.length === 1 && filtered.entries[0].id === target.id &&
      filtered.matched === 1, "Filter missed entry outside first page.");
    pass(currentTest, "Older matching entry found without loading another page.");

    currentTest = "Filtered Pagination and Counts";
    const a = await getFilteredDiaryPage(uid, pageMarker, "free", 20, 0);
    const b = await getFilteredDiaryPage(uid, pageMarker, "free", 20, 20);
    const c = await getFilteredDiaryPage(uid, pageMarker, "free", 100, 0);
    const ids = [...a.entries, ...b.entries].map(e => e.id);
    assert(a.entries.length === 20 && b.entries.length === 4 &&
      a.matched === 24 && b.matched === 24 && c.matched === 24 &&
      new Set(ids).size === 24 && JSON.stringify(ids) === JSON.stringify(c.entries.map(e => e.id)) &&
      a.total === page.total && b.total === page.total && filtered.total === page.total,
      "Filtered pagination or counts incorrect.");
    pass(currentTest, "24 matching entries across two non-overlapping pages.");

    currentTest = "Combined Template and Text Search";
    const match = await getFilteredDiaryPage(uid, `${pageMarker} gratitude`, "gratitude");
    const noMatch = await getFilteredDiaryPage(uid, `${pageMarker} gratitude`, "free");
    assert(match.matched === 1 && match.entries[0]?.id === target.id &&
      noMatch.matched === 0 && noMatch.entries.length === 0, "Combined search incorrect.");
    pass(currentTest, "Text search and category filter intersect correctly.");

    currentTest = "Legacy Free Writing Filter";
    const legacy = await createDiaryEntry(uid, {
      title: `${pageMarker} legacy`, content: `${pageMarker} legacy`,
      entryDate: "2026-01-01", templateId: null,
    });
    const legacyPage = await getFilteredDiaryPage(uid, `${pageMarker} legacy`, "free");
    assert(legacyPage.matched === 1 && legacyPage.entries[0]?.id === legacy.id,
      "Legacy entry missing from Free Writing.");
    pass(currentTest, "Null template IDs are included in Free Writing.");
  } catch (error) {
    fail(
      currentTest,
      error instanceof Error
        ? error.message
        : "Unexpected diary test error."
    );
  } finally {
    // Test 22: Remove only records created by this run.
    try {
      await withSecureDatabase(uid, async (db) => {
        await db.withTransactionAsync(async () => {
          await db.runAsync(
            "DELETE FROM diary_entries WHERE template_id = ? OR substr(title, 1, ?) = ?",
            marker, `${marker}-Pagination `.length, `${marker}-Pagination `
          );

          const remaining = await db.getFirstAsync<{
            total: number;
          }>(
            `SELECT COUNT(*) AS total
             FROM diary_entries
             WHERE template_id = ? OR substr(title, 1, ?) = ?`,
            marker, `${marker}-Pagination `.length, `${marker}-Pagination `
          );

          assert(
            remaining?.total === 0,
            "Temporary diary entries remain."
          );
        });
      });

      pass(
        "Test Data Cleanup",
        "Only temporary entries from this test run were removed."
      );
    } catch (error) {
      fail(
        "Test Data Cleanup",
        error instanceof Error
          ? error.message
          : "Temporary entry cleanup failed."
      );
    } finally {
      testing = false;
    }
  }

  return results;
}