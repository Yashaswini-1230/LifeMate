import DiaryTemplateLabel from "../../components/diary/DiaryTemplateLabel";
import {
  useCallback,
  useRef,
  useState,
} from "react";

import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ChevronRight,
  LockKeyhole,
} from "lucide-react-native";

import { auth } from "../../lib/firebase";
import { colors } from "../../theme/colors";
import { usePreferences } from "../../context/PreferencesContext";

import {
  getDiaryMonthSummary,
  getDiaryEntriesByDate,
} from "../../lib/diaryStorage";

import MonthlyCalendar, {
  calendarDateKey,
  todayDateKey,
} from "../../components/calendar/MonthlyCalendar";

import type {
  DiaryEntry,
  DiaryMood,
} from "../../types/diary";

const MOODS: Record<DiaryMood, string> = {
  happy: "😊",
  calm: "😌",
  neutral: "😐",
  sad: "😔",
  stressed: "😣",
};

function formatDate(
  value: string,
  language: string
): string {
  const [year, month, day] =
    value.split("-").map(Number);

  const date = new Date(2000, 0, 1);

  date.setFullYear(year, month - 1, day);

  return date.toLocaleDateString(language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function DiaryHistoryScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const { preferences, loading } =
    usePreferences();

  const uid = auth.currentUser?.uid;

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/diary/dashboard");
    }
  };

  // Development-only access until privacy lock is ready.
  if (
    !__DEV__ ||
    !uid ||
    loading ||
    !preferences?.features.diary
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <LockKeyhole
            size={42}
            color={colors.primary}
          />

          <Text style={styles.sectionTitle}>
            {t("diary.unavailable", {
              defaultValue: "Diary is unavailable",
            })}
          </Text>

          <Pressable
            style={styles.primaryButton}
            onPress={goBack}
          >
            <Text style={styles.primaryButtonText}>
              {t("common.back", {
                defaultValue: "Go back",
              })}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <DiaryHistory
      key={uid}
      uid={uid}
      onBack={goBack}
    />
  );
}

type HistoryProps = {
  uid: string;
  onBack: () => void;
};

type HistoryData = {
  date: string;
  markedDates: Record<string, number>;
  entries: DiaryEntry[];
};

function DiaryHistory({
  uid,
  onBack,
}: HistoryProps) {
  const router = useRouter();
  const { t, i18n } = useTranslation();

  const [selectedDate, setSelectedDate] =
    useState(todayDateKey);

  const [year, month] =
    selectedDate.split("-").map(Number);

  const [data, setData] =
    useState<HistoryData | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] =
    useState("");

  const requestId = useRef(0);
  const focused = useRef(false);

  const currentData =
    data?.date === selectedDate
      ? data
      : null;

  const entries = currentData?.entries ?? [];

  const markedDates =
    data?.date.slice(0, 7) ===
    selectedDate.slice(0, 7)
      ? data.markedDates
      : {};

  const loadHistory = useCallback(
    async (refresh = false) => {
      if (
        !focused.current ||
        auth.currentUser?.uid !== uid
      ) {
        return;
      }

      const currentRequest =
        ++requestId.current;

      const isCurrent = () =>
        focused.current &&
        requestId.current === currentRequest &&
        auth.currentUser?.uid === uid;

      setError("");
      setLoading(!refresh);
      setRefreshing(refresh);

      if (!refresh) {
        setData((previous) => {
          if (
            previous?.date.slice(0, 7) ===
            selectedDate.slice(0, 7)
          ) {
            return {
              ...previous,
              entries: [],
            };
          }

          return null;
        });
      }

      try {
        const summary =
          await getDiaryMonthSummary(
            uid,
            year,
            month
          );

        if (!isCurrent()) return;

        const result =
          await getDiaryEntriesByDate(
            uid,
            selectedDate
          );

        if (!isCurrent()) return;

        setData({
          date: selectedDate,
          markedDates: summary,
          entries: result,
        });
      } catch {
        if (isCurrent()) {
          setData(null);
          setError("load");
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [uid, year, month, selectedDate]
  );

  // Reload after returning from View, Edit or Delete.
  useFocusEffect(
    useCallback(() => {
      focused.current = true;

      void loadHistory();

      return () => {
        focused.current = false;
        requestId.current += 1;
      };
    }, [loadHistory])
  );

  const handleSelectDate = (date: string) => {
    if (
      date > todayDateKey() ||
      auth.currentUser?.uid !== uid ||
      date === selectedDate
    ) {
      return;
    }

    requestId.current += 1;
    setError("");
    setLoading(true);
    setSelectedDate(date);
  };

  const handleChangeMonth = (
    nextYear: number,
    nextMonth: number
  ) => {
    const today = todayDateKey();

    const firstDay = calendarDateKey(
      nextYear,
      nextMonth,
      1
    );

    if (firstDay > today) return;

    const isCurrentMonth =
      firstDay.slice(0, 7) ===
      today.slice(0, 7);

    handleSelectDate(
      isCurrentMonth ? today : firstDay
    );
  };

  const handleToday = () => {
    const today = todayDateKey();

    if (today === selectedDate) {
      void loadHistory();
    } else {
      handleSelectDate(today);
    }
  };

  const monthTotal = Object.values(
    markedDates
  ).reduce(
    (sum, count) => sum + count,
    0
  );

  const renderEntry = ({
    item,
  }: {
    item: DiaryEntry;
  }) => (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.entryCard,
        pressed && styles.pressed,
      ]}
      onPress={() => {
        if (
          !focused.current ||
          auth.currentUser?.uid !== uid
        ) {
          return;
        }

        router.push({
          pathname: "/diary/view",
          params: { id: item.id },
        });
      }}
    >
      <View style={styles.entryHeader}>
        <View style={styles.entryIcon}>
          {item.mood ? (
            <Text style={styles.mood}>
              {MOODS[item.mood]}
            </Text>
          ) : (
            <BookOpen
              size={21}
              color={colors.primaryDark}
            />
          )}
        </View>

        <View style={styles.entryDetails}>
          <Text
            style={styles.entryTitle}
            numberOfLines={2}
          >
            {item.title ||
              t("diary.untitled", {
                defaultValue: "Untitled entry",
              })}
          </Text>

          <Text
            style={styles.entryTime}
            numberOfLines={1}
          >
            {new Date(
              item.createdAt
            ).toLocaleTimeString(
              i18n.language,
              {
                hour: "numeric",
                minute: "2-digit",
              }
            )}
          </Text>
        </View>

        <ChevronRight
          size={21}
          color={colors.primaryDark}
        />
      </View>

      <DiaryTemplateLabel id={item.templateId} />
      <Text
        style={styles.entryPreview}
        numberOfLines={3}
      >
        {item.content.slice(0, 240)}
      </Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          style={styles.iconButton}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t("common.back", {
            defaultValue: "Go back",
          })}
        >
          <ArrowLeft
            size={23}
            color={colors.text}
          />
        </Pressable>

        <Text style={styles.headerTitle}>
          {t("diary.history", {
            defaultValue: "Diary History",
          })}
        </Text>

        <Pressable
          style={styles.todayButton}
          onPress={handleToday}
          accessibilityRole="button"
        >
          <Text style={styles.todayText}>
            {t("calendar.today", {
              defaultValue: "Today",
            })}
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={loading ? [] : entries}
        keyExtractor={(item) => item.id}
        renderItem={renderEntry}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() =>
              void loadHistory(true)
            }
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <View style={styles.hero}>
              <CalendarDays
                size={29}
                color={colors.primaryDark}
              />

              <Text style={styles.heroTitle}>
                {t("diary.historyTitle", {
                  defaultValue:
                    "Every day has a story.",
                })}
              </Text>

              <Text style={styles.heroDescription}>
                {t("diary.historyDescription", {
                  defaultValue:
                    "Revisit your thoughts, feelings and memories.",
                })}
              </Text>
            </View>

            <MonthlyCalendar
              year={year}
              month={month}
              selectedDate={selectedDate}
              markedDates={markedDates}
              onSelectDate={handleSelectDate}
              onChangeMonth={handleChangeMonth}
            />

            {!loading && !error && currentData && (
              <View style={styles.statsRow}>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>
                    {monthTotal.toLocaleString(
                      i18n.language
                    )}
                  </Text>

                  <Text style={styles.statLabel}>
                    {t("diary.monthEntries", {
                      defaultValue:
                        "Entries this month",
                    })}
                  </Text>
                </View>

                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>
                    {Object.keys(
                      markedDates
                    ).length.toLocaleString(
                      i18n.language
                    )}
                  </Text>

                  <Text style={styles.statLabel}>
                    {t("diary.writingDays", {
                      defaultValue:
                        "Writing days",
                    })}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.selectedHeader}>
              <View style={styles.selectedDetails}>
                <Text style={styles.sectionTitle}>
                  {formatDate(
                    selectedDate,
                    i18n.language
                  )}
                </Text>

                {!loading &&
                  !error &&
                  currentData && (
                    <Text style={styles.helperText}>
                      {t("diary.selectedEntryCount", {
                        defaultValue:
                          "{{count}} entries",
                        count: entries.length,
                      })}
                    </Text>
                  )}
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              size="large"
              color={colors.primary}
              style={styles.loader}
            />
          ) : error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>
                {t("diary.historyLoadError", {
                  defaultValue:
                    "Unable to load diary history.",
                })}
              </Text>

              <Pressable
                onPress={() =>
                  void loadHistory()
                }
              >
                <Text style={styles.retryText}>
                  {t("common.retry", {
                    defaultValue: "Try again",
                  })}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <BookOpen
                size={43}
                color={colors.primary}
              />

              <Text style={styles.emptyTitle}>
                {t("diary.noEntriesOnDate", {
                  defaultValue:
                    "No entries on this date",
                })}
              </Text>

              <Text style={styles.helperText}>
                {t("diary.selectAnotherDate", {
                  defaultValue:
                    "Select another date to explore your memories.",
                })}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          <View style={styles.privacyNotice}>
            <LockKeyhole
              size={15}
              color={colors.muted}
            />

            <Text style={styles.privacyText}>
              {t("diary.developmentPrivacy", {
                defaultValue:
                  "Encrypted local storage. Privacy lock pending. Use test data only.",
              })}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 10,
  },

  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 21,
    fontWeight: "800",
    color: colors.text,
  },

  todayButton: {
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    minHeight: 42,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  todayText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primaryDark,
  },

  content: {
    padding: 20,
    paddingBottom: 32,
    flexGrow: 1,
  },

  listHeader: {
    gap: 18,
    marginBottom: 15,
  },

  hero: {
    backgroundColor: colors.primarySoft,
    borderRadius: 22,
    padding: 20,
    gap: 10,
  },

  heroTitle: {
    fontSize: 23,
    fontWeight: "800",
    color: colors.primaryDark,
  },

  heroDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.text,
  },

  statsRow: {
    flexDirection: "row",
    gap: 12,
  },

  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    padding: 16,
    gap: 6,
  },

  statNumber: {
    fontSize: 25,
    fontWeight: "800",
    color: colors.primaryDark,
  },

  statLabel: {
    fontSize: 12,
    color: colors.muted,
  },

  selectedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  selectedDetails: {
    flex: 1,
    gap: 5,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
  },

  helperText: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },

  entryCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
    padding: 16,
    marginBottom: 12,
    gap: 12,
  },

  pressed: {
    opacity: 0.75,
  },

  entryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  entryIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  mood: {
    fontSize: 24,
  },

  entryDetails: {
    flex: 1,
    gap: 5,
  },

  entryTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },

  entryTime: {
    fontSize: 11,
    color: colors.muted,
  },

  entryPreview: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.muted,
  },

  emptyCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 26,
    gap: 12,
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },

  loader: {
    marginVertical: 35,
  },

  errorCard: {
    backgroundColor: "#FFF1F1",
    borderRadius: 15,
    padding: 17,
    gap: 12,
  },

  errorText: {
    fontSize: 14,
    color: "#B43B3B",
  },

  retryText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.primaryDark,
  },

  privacyNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 8,
  },

  privacyText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 18,
    color: colors.muted,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 18,
  },

  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 13,
  },

  primaryButtonText: {
    color: colors.white,
    fontWeight: "700",
    fontSize: 14,
  },
});