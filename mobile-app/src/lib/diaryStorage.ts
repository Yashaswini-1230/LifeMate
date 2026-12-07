import * as Crypto from "expo-crypto";
import { withSecureDatabase } from "./secureDatabase";

import type {
  DiaryEntry,
  DiaryEntryInput,
  DiaryMood,
} from "../types/diary";

interface DiaryRow {
  id: string;
  title: string;
  content: string;
  mood: DiaryMood | null;
  entry_date: string;
  template_id: string | null;
  created_at: string;
  updated_at: string;
}

const VALID_MOODS: DiaryMood[] = [
  "happy",
  "calm",
  "neutral",
  "sad",
  "stressed",
];

// Convert database records into application objects.
function mapDiaryRow(row: DiaryRow): DiaryEntry {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    mood: row.mood,
    entryDate: row.entry_date,
    templateId: row.template_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Validate calendar dates without timezone conversion.
function validateEntryDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Invalid diary entry date.");
  }

  const parsed = new Date(`${date}T00:00:00.000Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new Error("Invalid diary entry date.");
  }
}

// Validate and normalize user input.
function normalizeInput(input: DiaryEntryInput) {
  const title = input.title?.trim() ?? "";
  const content = input.content;
  const mood = input.mood ?? null;
  const templateId = input.templateId?.trim() || null;

  if (!content.trim()) {
    throw new Error("Diary content cannot be empty.");
  }

  if (mood !== null && !VALID_MOODS.includes(mood)) {
    throw new Error("Invalid diary mood.");
  }

  validateEntryDate(input.entryDate);

  return {
    title,
    content,
    mood,
    entryDate: input.entryDate,
    templateId,
  };
}

// CREATE
export async function createDiaryEntry(
  uid: string,
  input: DiaryEntryInput
): Promise<DiaryEntry> {
  const data = normalizeInput(input);

  const id = Crypto.randomUUID();
  const now = new Date().toISOString();

  return withSecureDatabase(uid, async (db) => {
    await db.runAsync(
      `INSERT INTO diary_entries (
        id,
        title,
        content,
        mood,
        entry_date,
        template_id,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      data.title,
      data.content,
      data.mood,
      data.entryDate,
      data.templateId,
      now,
      now
    );

    const row = await db.getFirstAsync<DiaryRow>(
      "SELECT * FROM diary_entries WHERE id = ?",
      id
    );

    if (!row) {
      throw new Error("Unable to retrieve saved diary entry.");
    }

    return mapDiaryRow(row);
  });
}

// READ: List entries with pagination.
export async function getDiaryEntries(
  uid: string,
  limit = 30,
  offset = 0
): Promise<DiaryEntry[]> {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new Error("Invalid pagination values.");
  }

  return withSecureDatabase(uid, async (db) => {
    const rows = await db.getAllAsync<DiaryRow>(
      `SELECT * FROM diary_entries
       ORDER BY entry_date DESC, created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
      limit,
      offset
    );

    return rows.map(mapDiaryRow);
  });
}

// READ: Retrieve one entry.
export async function getDiaryEntryById(
  uid: string,
  id: string
): Promise<DiaryEntry | null> {
  return withSecureDatabase(uid, async (db) => {
    const row = await db.getFirstAsync<DiaryRow>(
      "SELECT * FROM diary_entries WHERE id = ?",
      id
    );

    return row ? mapDiaryRow(row) : null;
  });
}

// UPDATE
export async function updateDiaryEntry(
  uid: string,
  id: string,
  input: DiaryEntryInput
): Promise<DiaryEntry> {
  const data = normalizeInput(input);
  const now = new Date().toISOString();

  return withSecureDatabase(uid, async (db) => {
    const result = await db.runAsync(
      `UPDATE diary_entries
       SET title = ?,
           content = ?,
           mood = ?,
           entry_date = ?,
           template_id = ?,
           updated_at = ?
       WHERE id = ?`,
      data.title,
      data.content,
      data.mood,
      data.entryDate,
      data.templateId,
      now,
      id
    );

    if (result.changes !== 1) {
      throw new Error("Diary entry not found.");
    }

    const row = await db.getFirstAsync<DiaryRow>(
      "SELECT * FROM diary_entries WHERE id = ?",
      id
    );

    if (!row) {
      throw new Error("Unable to retrieve updated diary entry.");
    }

    return mapDiaryRow(row);
  });
}

// DELETE
export async function deleteDiaryEntry(
  uid: string,
  id: string
): Promise<void> {
  await withSecureDatabase(uid, async (db) => {
    const result = await db.runAsync(
      "DELETE FROM diary_entries WHERE id = ?",
      id
    );

    if (result.changes !== 1) {
      throw new Error("Diary entry not found.");
    }
  });
}

// SEARCH
export async function searchDiaryEntries(
  uid: string,
  query: string,
  limit = 30,
  offset = 0
): Promise<DiaryEntry[]> {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new Error("Invalid pagination values.");
  }

  const searchText = query.trim();

  if (!searchText) {
    return getDiaryEntries(uid, limit, offset);
  }

  // Escape SQL LIKE wildcard characters.
  const escaped = searchText.replace(/[\\%_]/g, "\\$&");
  const pattern = `%${escaped}%`;

  return withSecureDatabase(uid, async (db) => {
    const rows = await db.getAllAsync<DiaryRow>(
      `SELECT * FROM diary_entries
       WHERE title LIKE ? ESCAPE '\\'
          OR content LIKE ? ESCAPE '\\'
       ORDER BY entry_date DESC, created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
      pattern,
      pattern,
      limit,
      offset
    );

    return rows.map(mapDiaryRow);
  });
}

// HISTORY: Retrieve entries for a selected date.
export async function getDiaryEntriesByDate(
  uid: string,
  date: string
): Promise<DiaryEntry[]> {
  validateEntryDate(date);

  return withSecureDatabase(uid, async (db) => {
    const rows = await db.getAllAsync<DiaryRow>(
      `SELECT * FROM diary_entries
       WHERE entry_date = ?
       ORDER BY created_at DESC, id DESC`,
      date
    );

    return rows.map(mapDiaryRow);
  });
}

// Count all entries for dashboard statistics.
export async function getDiaryEntryCount(
  uid: string
): Promise<number> {
  return withSecureDatabase(uid, async (db) => {
    const result = await db.getFirstAsync<{
      total: number;
    }>(
      "SELECT COUNT(*) AS total FROM diary_entries"
    );

    return result?.total ?? 0;
  });
}
// HISTORY: Count diary entries for each day of a month.
export async function getDiaryMonthSummary(
  uid: string,
  year: number,
  month: number
): Promise<Record<string, number>> {
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new Error("Invalid diary calendar month.");
  }

  const prefix =
    `${String(year).padStart(4, "0")}-` +
    `${String(month).padStart(2, "0")}`;

  const startDate = `${prefix}-01`;
  const endDate = `${prefix}-31`;

  return withSecureDatabase(uid, async (db) => {
    const rows = await db.getAllAsync<{
      entry_date: string;
      total: number;
    }>(
      `SELECT entry_date, COUNT(*) AS total
       FROM diary_entries
       WHERE entry_date >= ?
         AND entry_date <= ?
       GROUP BY entry_date
       ORDER BY entry_date ASC`,
      startDate,
      endDate
    );

    const summary: Record<string, number> = {};

    for (const row of rows) {
      summary[row.entry_date] = row.total;
    }

    return summary;
  });
}
// Filter and search the entire database before applying pagination.
export async function getFilteredDiaryPage(uid: string, query: string, filter: import("../constants/diaryTemplates").DiaryTemplateFilter, limit = 20, offset = 0) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid pagination values.");
  const clauses: string[] = [];
  const params: string[] = [];
  if (filter === "free") clauses.push("(template_id IS NULL OR template_id = 'free')");
  else if (filter !== "all") { clauses.push("template_id = ?"); params.push(filter); }
  if (query.trim()) {
    const pattern = `%${query.trim().replace(/[\\%_]/g, "\\$&")}%`;
    clauses.push("(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }
  const where = clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
  return withSecureDatabase(uid, async db => {
    const rows = await db.getAllAsync<DiaryRow>(`SELECT * FROM diary_entries${where} ORDER BY entry_date DESC, created_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, limit, offset);
    const matched = await db.getFirstAsync<{total: number}>(`SELECT COUNT(*) AS total FROM diary_entries${where}`, ...params);
    const total = await db.getFirstAsync<{total: number}>("SELECT COUNT(*) AS total FROM diary_entries");
    return { entries: rows.map(mapDiaryRow), matched: matched?.total ?? 0, total: total?.total ?? 0 };
  });
}
