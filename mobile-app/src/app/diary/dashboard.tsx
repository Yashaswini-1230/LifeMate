import DiaryTemplateLabel from "../../components/diary/DiaryTemplateLabel";
import { DIARY_TEMPLATES, type DiaryTemplateFilter } from "../../constants/diaryTemplates";
import { useCallback, useRef, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  TextInput,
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
  Plus,
  Search,
  LockKeyhole,
  CalendarDays,
  X,
  ChevronRight,
} from "lucide-react-native";

import { auth } from "../../lib/firebase";
import { usePreferences } from "../../context/PreferencesContext";
import { colors } from "../../theme/colors";

import {
  getFilteredDiaryPage,
} from "../../lib/diaryStorage";

import type {
  DiaryEntry,
  DiaryMood,
} from "../../types/diary";

const PAGE_SIZE = 20;

const MOODS: Record<DiaryMood, string> = {
  happy: "😊",
  calm: "😌",
  neutral: "😐",
  sad: "😔",
  stressed: "😣",
};

function formatDate(date: string, language: string) {
  const [year, month, day] = date.split("-").map(Number);

  return new Date(year, month - 1, day).toLocaleDateString(
    language,
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    }
  );
}

export default function DiaryScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const { preferences, loading } = usePreferences();
  const uid = auth.currentUser?.uid;

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/private");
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
          <LockKeyhole size={40} color={colors.primary} />

          <Text style={styles.sectionTitle}>
            {t("diary.unavailable", {
              defaultValue: "Diary is unavailable",
            })}
          </Text>

          <Pressable style={styles.primaryButton} onPress={goBack}>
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
    <DiaryDashboard
      key={uid}
      uid={uid}
      onBack={goBack}
    />
  );
}

type DashboardProps = {
  uid: string;
  onBack: () => void;
};

function DiaryDashboard({
  uid,
  onBack,
}: DashboardProps) {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [matched, setMatched] = useState(0);
  const [filter, setFilter] = useState<DiaryTemplateFilter>("all");
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const requestId = useRef(0);
  const focused = useRef(false);
  const busy = useRef(false);

  const loadEntries = useCallback(
    async (
      searchText: string,
      append = false,
      offset = 0,
      refresh = false
    ) => {
      if (
        !focused.current ||
        auth.currentUser?.uid !== uid
      ) {
        return;
      }

      if (append && busy.current) {
        return;
      }

      const currentRequest = ++requestId.current;

      busy.current = true;

      const isCurrent = () =>
        focused.current &&
        requestId.current === currentRequest &&
        auth.currentUser?.uid === uid;

      setError("");
      setLoading(!append && !refresh);
      setRefreshing(refresh);
      setLoadingMore(append);

      if (!append && !refresh) {
        setEntries([]);
        setHasMore(false);
      }

      try {
        const page = await getFilteredDiaryPage(uid, searchText, filter, PAGE_SIZE, offset);
        if (!isCurrent()) return;
        const result = page.entries;
        setMatched(page.matched);

        setEntries((previous) => {
          if (!append) return result;

          const existingIds = new Set(
            previous.map((entry) => entry.id)
          );

          return [
            ...previous,
            ...result.filter(
              (entry) => !existingIds.has(entry.id)
            ),
          ];
        });

        setTotal(page.total);
        setHasMore(offset + result.length < page.matched);
      } catch {
        if (isCurrent()) {
          setError("load");
        }
      } finally {
        if (isCurrent()) {
          busy.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [uid, filter]
  );

  // Reload entries whenever the dashboard gains focus.
  useFocusEffect(
    useCallback(() => {
      focused.current = true;

      void loadEntries(activeQuery);

      return () => {
        focused.current = false;
        requestId.current += 1;
        busy.current = false;
      };
    }, [activeQuery, loadEntries])
  );

  const handleSearch = () => {
    const nextQuery = query.trim();

    if (nextQuery === activeQuery) {
      void loadEntries(nextQuery);
    } else {
      setActiveQuery(nextQuery);
    }
  };

  const clearSearch = () => {
    setQuery("");

    if (activeQuery) {
      setActiveQuery("");
    } else {
      void loadEntries("");
    }
  };

  const handleRefresh = () => {
    void loadEntries(activeQuery, false, 0, true);
  };

  const handleLoadMore = () => {
    if (
      !hasMore ||
      loading ||
      refreshing ||
      loadingMore ||
      busy.current
    ) {
      return;
    }

    void loadEntries(
      activeQuery,
      true,
      entries.length
    );
  };

  const renderEntry = ({ item }: { item: DiaryEntry }) => (
  <Pressable
    accessibilityRole="button"
    style={({ pressed }) => [
      styles.entryCard,
      pressed && { opacity: 0.75 },
    ]}
    onPress={() => {
      if (auth.currentUser?.uid !== uid) {
        return;
      }

      router.push({
        pathname: "/diary/view",
        params: { id: item.id },
      });
    }}
  >
    <View style={styles.entryHeader}>
      <View style={styles.dateRow}>
        <CalendarDays
          size={14}
          color={colors.primary}
        />

        <Text style={styles.entryDate}>
          {formatDate(
            item.entryDate,
            i18n.language
          )}
        </Text>
      </View>

      {item.mood && (
        <Text style={styles.mood}>
          {MOODS[item.mood]}
        </Text>
      )}
    </View>

    <DiaryTemplateLabel id={item.templateId} />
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
      style={styles.entryPreview}
      numberOfLines={3}
    >
      {item.content.slice(0, 240)}
    </Text>

    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: 5,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: "600",
          color: colors.primaryDark,
        }}
      >
        {t("diary.readEntry", {
          defaultValue: "Read entry",
        })}
      </Text>

      <ChevronRight
        size={17}
        color={colors.primaryDark}
      />
    </View>
  </Pressable>
);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={t("common.back", {
            defaultValue: "Go back",
          })}
        >
          <ArrowLeft size={23} color={colors.text} />
        </Pressable>

        <Text style={styles.headerTitle}>
          {t("diary.title", {
            defaultValue: "My Diary",
          })}
        </Text>

        <View style={styles.headerSpacer} />
      </View>

      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        renderItem={renderEntry}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.dashboardHeader}>
            <View style={styles.hero}>
              <View style={styles.heroIcon}>
                <BookOpen
                  size={28}
                  color={colors.primaryDark}
                />
              </View>

              <Text style={styles.heroTitle}>
                {t("diary.heroTitle", {
                  defaultValue: "A little space for you.",
                })}
              </Text>

              <Text style={styles.heroDescription}>
                {t("diary.heroDescription", {
                  defaultValue:
                    "Your thoughts, your feelings, your story.",
                })}
              </Text>

              <View style={styles.statRow}>
                <Text style={styles.statNumber}>
                  {total.toLocaleString(i18n.language)}
                </Text>

                <Text style={styles.statLabel}>
                  {t("diary.totalEntries", {
                    defaultValue: "Total entries",
                  })}
                </Text>
              </View>
            </View>

            {/* Enabled in the next implementation step. */}
            <Pressable
  accessibilityRole="button"
  style={styles.primaryButton}
  onPress={() => router.push("/diary/new")}
>
  <Plus size={21} color="#FFFFFF" />

  <Text style={styles.primaryButtonText}>
    {t("diary.writeEntry", {
      defaultValue: "Write an entry",
    })}
  </Text>
</Pressable>

            {/* <Text style={styles.developmentText}>
              {t("diary.editorPending", {
                defaultValue:
                  "Writing screen is under development.",
              })}
            </Text> */}

            <Pressable
  accessibilityRole="button"
  style={({ pressed }) => [
    styles.historyButton,
    pressed && { opacity: 0.75 },
  ]}
  onPress={() => {
    if (auth.currentUser?.uid !== uid) {
      return;
    }

    router.push("/diary/history");
  }}
>
  <View style={styles.historyIcon}>
    <CalendarDays
      size={24}
      color={colors.primaryDark}
    />
  </View>

  <View style={styles.historyDetails}>
    <Text style={styles.historyTitle}>
      {t("diary.history", {
        defaultValue: "Diary History",
      })}
    </Text>

    <Text style={styles.historyDescription}>
      {t("diary.historyButtonDescription", {
        defaultValue:
          "Explore your memories by date",
      })}
    </Text>
  </View>

  <ChevronRight
    size={22}
    color={colors.primaryDark}
  />
</Pressable>

            <View style={styles.searchBox}>
              <Search size={20} color={colors.muted} />

              <TextInput
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={handleSearch}
                placeholder={t("diary.searchPlaceholder", {
                  defaultValue: "Search your memories",
                })}
                placeholderTextColor={colors.muted}
                returnKeyType="search"
                style={styles.searchInput}
              />

              {query.length > 0 && (
                <Pressable
                  onPress={clearSearch}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                >
                  <X size={18} color={colors.muted} />
                </Pressable>
              )}

              <Pressable
                onPress={handleSearch}
                accessibilityRole="button"
                accessibilityLabel={t("diary.search", {
                  defaultValue: "Search",
                })}
                style={styles.searchButton}
              >
                <ChevronRight
                  size={20}
                  color={colors.primaryDark}
                />
              </Pressable>
            </View>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {([{ id: "all", label: "All" }, ...DIARY_TEMPLATES] as const).map(item => (
                <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: filter === item.id }} onPress={() => {
                  if (filter === item.id) return;
                  requestId.current += 1;
                  setEntries([]); setHasMore(false); setLoading(true); setFilter(item.id);
                }} style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 20, backgroundColor: filter === item.id ? colors.primaryDark : colors.primarySoft }}>
                  <Text style={{ color: filter === item.id ? colors.white : colors.primaryDark, fontSize: 12, fontWeight: "600" }}>{t(`diary.templates.${item.id}.label`, { defaultValue: item.label })}</Text>
                </Pressable>
              ))}
            </View>
            {!loading && !error && <Text style={{ color: colors.muted }}>{t("diary.matchCount", { defaultValue: "{{count}} matching entries", count: matched })}</Text>}
            <Text style={styles.sectionTitle}>
              {activeQuery || filter !== "all"
                ? t("diary.searchResults", {
                    defaultValue: "Search results",
                  })
                : t("diary.recentEntries", {
                    defaultValue: "Recent entries",
                  })}
            </Text>

            {error !== "" && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>
                  {t("diary.loadError", {
                    defaultValue:
                      "Unable to load diary entries.",
                  })}
                </Text>

                <Pressable
                  onPress={() =>
                    void loadEntries(activeQuery)
                  }
                >
                  <Text style={styles.retryText}>
                    {t("common.retry", {
                      defaultValue: "Try again",
                    })}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              size="large"
              color={colors.primary}
              style={styles.loader}
            />
          ) : error ? undefined : (
            <View style={styles.emptyCard}>
              <BookOpen
                size={44}
                color={colors.primary}
              />

              <Text style={styles.emptyTitle}>
                {activeQuery || filter !== "all"
                  ? t("diary.noResults", {
                      defaultValue: "No matching entries",
                    })
                  : t("diary.emptyTitle", {
                      defaultValue:
                        "Your story starts here",
                    })}
              </Text>

              <Text style={styles.emptyDescription}>
                {activeQuery || filter !== "all"
                  ? t("diary.noResultsDescription", {
                      defaultValue:
                        "Try another search or writing style.",
                    })
                  : t("diary.emptyDescription", {
                      defaultValue:
                        "Your diary entries will appear here.",
                    })}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {loadingMore ? (
              <ActivityIndicator color={colors.primary} />
            ) : hasMore && !loading && !error ? (
              <Pressable
                style={styles.loadMoreButton}
                onPress={handleLoadMore}
              >
                <Text style={styles.loadMoreText}>
                  {t("diary.loadMore", {
                    defaultValue: "Load more entries",
                  })}
                </Text>
              </Pressable>
            ) : null}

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
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
    historyButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 15,
    gap: 12,
  },

  historyIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  historyDetails: {
    flex: 1,
    gap: 5,
  },

  historyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },

  historyDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerSpacer: {
    width: 42,
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 22,
    fontWeight: "800",
    color: colors.text,
  },
  content: {
    padding: 20,
    paddingBottom: 32,
    flexGrow: 1,
  },
  dashboardHeader: {
    gap: 16,
    marginBottom: 16,
  },
  hero: {
    backgroundColor: colors.primarySoft,
    borderRadius: 24,
    padding: 22,
    gap: 10,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 17,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.primaryDark,
  },
  heroDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.text,
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: "800",
    color: colors.primaryDark,
  },
  statLabel: {
    fontSize: 14,
    color: colors.text,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    minHeight: 54,
    borderRadius: 17,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  disabledButton: {
    opacity: 0.55,
  },
  developmentText: {
    fontSize: 12,
    color: colors.muted,
    textAlign: "center",
    marginTop: -8,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 54,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    paddingVertical: 14,
  },
  searchButton: {
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    padding: 8,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: colors.text,
  },
  entryCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
    padding: 17,
    marginBottom: 12,
    gap: 9,
  },
  entryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  entryDate: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.primaryDark,
  },
  mood: {
    fontSize: 23,
  },
  entryTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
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
    borderRadius: 22,
    padding: 30,
    gap: 13,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  emptyDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.muted,
    textAlign: "center",
  },
  loader: {
    marginVertical: 35,
  },
  errorBox: {
    backgroundColor: "#FFF1F1",
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  errorText: {
    color: "#B43B3B",
    fontSize: 14,
  },
  retryText: {
    color: colors.primaryDark,
    fontWeight: "700",
  },
  footer: {
    gap: 18,
    paddingVertical: 12,
  },
  loadMoreButton: {
    backgroundColor: colors.primarySoft,
    borderRadius: 14,
    padding: 15,
    alignItems: "center",
  },
  loadMoreText: {
    color: colors.primaryDark,
    fontWeight: "700",
  },
  privacyNotice: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 8,
  },
  privacyText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 18,
    color: colors.muted,
    textAlign: "center",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 18,
  },
});