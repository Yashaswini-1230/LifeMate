import DiaryTemplateLabel from "../../components/diary/DiaryTemplateLabel";
import { useCallback, useRef, useState } from "react";

import {
    View,
    Text,
    StyleSheet,
    Pressable,
    ScrollView,
    ActivityIndicator,
    Alert,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import {
    useRouter,
    useLocalSearchParams,
    useFocusEffect,
    usePreventRemove,
} from "expo-router";

import { useTranslation } from "react-i18next";

import {
    ArrowLeft,
    CalendarDays,
    Pencil,
    Trash2,
    LockKeyhole,
    BookOpen,
} from "lucide-react-native";

import { auth } from "../../lib/firebase";
import { colors } from "../../theme/colors";
import { usePreferences } from "../../context/PreferencesContext";

import {
    getDiaryEntryById,
    deleteDiaryEntry,
} from "../../lib/diaryStorage";

import type {
    DiaryEntry,
    DiaryMood,
} from "../../types/diary";

const MOODS: Record<
    DiaryMood,
    { emoji: string; label: string }
> = {
    happy: { emoji: "😊", label: "Happy" },
    calm: { emoji: "😌", label: "Calm" },
    neutral: { emoji: "😐", label: "Neutral" },
    sad: { emoji: "😔", label: "Sad" },
    stressed: { emoji: "😣", label: "Stressed" },
};

function formatDate(date: string, language: string) {
    const [year, month, day] = date.split("-").map(Number);

    return new Date(
        year,
        month - 1,
        day
    ).toLocaleDateString(language, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
}

export default function ViewDiaryScreen() {
    const router = useRouter();
    const { t } = useTranslation();

    const { id } = useLocalSearchParams<{
        id?: string;
    }>();

    const { preferences, loading } = usePreferences();
    const uid = auth.currentUser?.uid;

    const goBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace("/diary/dashboard");
        }
    };

    if (
        !__DEV__ ||
        !uid ||
        loading ||
        !preferences?.features.diary ||
        typeof id !== "string" ||
        !id.trim()
    ) {
        return (
            <SafeAreaView style={styles.container}>
                <View style={styles.center}>
                    <LockKeyhole
                        size={42}
                        color={colors.primary}
                    />

                    <Text style={styles.title}>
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
        <DiaryEntryDetails
            key={`${uid}:${id}`}
            uid={uid}
            id={id}
        />
    );
}

function DiaryEntryDetails({
    uid,
    id,
}: {
    uid: string;
    id: string;
}) {
    const router = useRouter();
    const { t, i18n } = useTranslation();

    const [entry, setEntry] =
        useState<DiaryEntry | null>(null);

    const [loading, setLoading] = useState(true);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState("");

    const focused = useRef(false);
    const requestId = useRef(0);
    const busy = useRef(false);
    const confirming = useRef(false);

    const isActive = () =>
        focused.current &&
        auth.currentUser?.uid === uid;

    const goBack = () => {
        if (busy.current) return;

        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace("/diary/dashboard");
        }
    };

    usePreventRemove(deleting, () => {
        // Prevent navigation while deletion is running.
    });

    const loadEntry = useCallback(async () => {
        if (
            !focused.current ||
            auth.currentUser?.uid !== uid ||
            busy.current
        ) {
            return;
        }

        const currentRequest = ++requestId.current;

        const isCurrent = () =>
            focused.current &&
            requestId.current === currentRequest &&
            auth.currentUser?.uid === uid;

        setLoading(true);
        setError("");
        setEntry(null);

        try {
            const result = await getDiaryEntryById(uid, id);

            if (!isCurrent()) return;

            setEntry(result);

            if (!result) {
                setError("missing");
            }
        } catch {
            if (isCurrent()) {
                setError("load");
            }
        } finally {
            if (isCurrent()) {
                setLoading(false);
            }
        }
    }, [uid, id]);

    useFocusEffect(
        useCallback(() => {
            focused.current = true;

            void loadEntry();

            return () => {
                focused.current = false;
                requestId.current += 1;
            };
        }, [loadEntry])
    );

    const performDelete = async () => {
        if (
            busy.current ||
            !isActive() ||
            !entry
        ) {
            return;
        }

        busy.current = true;
        setDeleting(true);
        setError("");

        try {
            await deleteDiaryEntry(uid, id);

            if (isActive()) {
                setEntry(null);
                setError("deleted");
            }
        } catch {
            if (isActive()) {
                setError("delete");
            }
        } finally {
            busy.current = false;

            if (isActive()) {
                setDeleting(false);
            }
        }
    };

    const confirmDelete = () => {
  if (
    !entry ||
    busy.current ||
    confirming.current ||
    error === "delete" ||
    !isActive()
  ) {
    return;
  }

        confirming.current = true;

        Alert.alert(
            t("diary.deleteTitle", {
                defaultValue: "Delete this entry?",
            }),
            t("diary.deleteMessage", {
                defaultValue:
                    "This diary entry will be removed. This action cannot be undone.",
            }),
            [
                {
                    text: t("common.cancel", {
                        defaultValue: "Cancel",
                    }),
                    style: "cancel",
                    onPress: () => {
                        confirming.current = false;
                    },
                },
                {
                    text: t("common.delete", {
                        defaultValue: "Delete",
                    }),
                    style: "destructive",
                    onPress: () => {
                        confirming.current = false;
                        void performDelete();
                    },
                },
            ],
            {
                cancelable: true,
                onDismiss: () => {
                    confirming.current = false;
                },
            }
        );
    };

    const wordCount = entry?.content.trim()
        ? entry.content.trim().split(/\s+/).length
        : 0;

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <Pressable
                    style={styles.iconButton}
                    onPress={goBack}
                    disabled={deleting}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <ArrowLeft
                        size={23}
                        color={colors.text}
                    />
                </Pressable>

                <Text style={styles.headerTitle}>
                    {t("diary.viewEntry", {
                        defaultValue: "Diary entry",
                    })}
                </Text>

                <View style={styles.headerSpacer} />
            </View>

            {loading || deleting ? (
                <View style={styles.center}>
                    <ActivityIndicator
                        size="large"
                        color={colors.primary}
                    />

                    <Text style={styles.helperText}>
                        {deleting
                            ? t("diary.deleting", {
                                defaultValue: "Deleting entry...",
                            })
                            : t("diary.loadingEntry", {
                                defaultValue: "Loading entry...",
                            })}
                    </Text>
                </View>
            ) : !entry ? (
                <View style={styles.center}>
                    <BookOpen
                        size={44}
                        color={colors.primary}
                    />

                    <Text style={styles.title}>
                        {error === "deleted"
                            ? t("diary.deleted", {
                                defaultValue: "Entry deleted",
                            })
                            : error === "missing"
                                ? t("diary.entryMissing", {
                                    defaultValue: "Entry not found",
                                })
                                : t("diary.entryLoadError", {
                                    defaultValue:
                                        "Unable to load this entry",
                                })}
                    </Text>

                    {error === "load" && (
                        <Pressable
                            style={styles.primaryButton}
                            onPress={() => void loadEntry()}
                        >
                            <Text style={styles.primaryButtonText}>
                                {t("common.retry", {
                                    defaultValue: "Try again",
                                })}
                            </Text>
                        </Pressable>
                    )}

                    <Pressable
                        style={styles.primaryButton}
                        onPress={goBack}
                    >
                        <Text style={styles.primaryButtonText}>
                            {t("diary.backToDiary", {
                                defaultValue: "Back to diary",
                            })}
                        </Text>
                    </Pressable>
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.content}
                    showsVerticalScrollIndicator={false}
                >
                    <View style={styles.hero}>
                        <View style={styles.dateRow}>
                            <CalendarDays
                                size={19}
                                color={colors.primaryDark}
                            />

                            <Text style={styles.dateText}>
                                {formatDate(
                                    entry.entryDate,
                                    i18n.language
                                )}
                            </Text>
                        </View>

                        <DiaryTemplateLabel id={entry.templateId} showPurpose />
                        <Text style={styles.entryTitle}>
                            {entry.title ||
                                t("diary.untitled", {
                                    defaultValue: "Untitled entry",
                                })}
                        </Text>

                        {entry.mood && (
                            <View style={styles.moodCard}>
                                <Text style={styles.moodEmoji}>
                                    {MOODS[entry.mood].emoji}
                                </Text>

                                <Text style={styles.moodLabel}>
                                    {t(
                                        `diary.moods.${entry.mood}`,
                                        {
                                            defaultValue:
                                                MOODS[entry.mood].label,
                                        }
                                    )}
                                </Text>
                            </View>
                        )}
                    </View>

                    <View style={styles.actions}>
                        <Pressable
                            disabled={deleting || error === "delete"}
                            accessibilityRole="button"
                            accessibilityState={{
                                disabled: deleting || error === "delete",
                            }}
                            style={[
                                styles.actionButton,
                                styles.editButton,
                                (deleting || error === "delete") &&
                                styles.disabledButton,
                            ]}
                            onPress={() => {
                                if (
                                    !entry ||
                                    busy.current ||
                                    confirming.current ||
                                    error === "delete" ||
                                    !isActive()
                                ) {
                                    return;
                                }

                                router.push({
                                    pathname: "/diary/edit",
                                    params: {
                                        id: entry.id,
                                    },
                                });
                            }}
                        >
                            <Pencil
                                size={18}
                                color={colors.primaryDark}
                            />

                            <Text style={styles.editText}>
                                {t("common.edit", {
                                    defaultValue: "Edit",
                                })}
                            </Text>
                        </Pressable>

                        <Pressable
                            style={[
                                styles.actionButton,
                                styles.deleteButton,
                            ]}
                            onPress={confirmDelete}
                            disabled={deleting || error === "delete"}
                            accessibilityRole="button"
                        >
                            <Trash2
                                size={18}
                                color="#B43B3B"
                            />

                            <Text style={styles.deleteText}>
                                {t("common.delete", {
                                    defaultValue: "Delete",
                                })}
                            </Text>
                        </Pressable>
                    </View>

                    {error === "delete" && (
                        <View style={styles.errorCard}>
                            <Text style={styles.deleteText}>
                                {t("diary.deleteError", {
                                    defaultValue:
                                        "Unable to confirm deletion. Reload the entry before trying again.",
                                })}
                            </Text>

                            <Pressable
                                onPress={() => void loadEntry()}
                            >
                                <Text style={styles.editText}>
                                    {t("common.retry", {
                                        defaultValue: "Reload entry",
                                    })}
                                </Text>
                            </Pressable>
                        </View>
                    )}

                    <View style={styles.readingCard}>
                        <Text style={styles.entryContent}>
                            {entry.content}
                        </Text>

                        <View style={styles.counterRow}>
                            <Text style={styles.helperText}>
                                {t("diary.wordCount", {
                                    defaultValue: "{{count}} words",
                                    count: wordCount,
                                })}
                            </Text>

                            <Text style={styles.helperText}>
                                {t("diary.characterCount", {
                                    defaultValue: "{{count}} characters",
                                    count: entry.content.length,
                                })}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.metadata}>
                        <Text style={styles.helperText}>
                            {t("diary.createdAt", {
                                defaultValue: "Created",
                            })}
                            {": "}
                            {new Date(
                                entry.createdAt
                            ).toLocaleString(i18n.language)}
                        </Text>

                        <Text style={styles.helperText}>
                            {t("diary.updatedAt", {
                                defaultValue: "Last updated",
                            })}
                            {": "}
                            {new Date(
                                entry.updatedAt
                            ).toLocaleString(i18n.language)}
                        </Text>
                    </View>

                    <View style={styles.privacyNotice}>
                        <LockKeyhole
                            size={18}
                            color={colors.primaryDark}
                        />

                        <Text style={styles.privacyText}>
                            {t("diary.developmentPrivacy", {
                                defaultValue:
                                    "Encrypted local storage. Privacy lock pending. Use test data only.",
                            })}
                        </Text>
                    </View>
                </ScrollView>
            )}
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
        justifyContent: "space-between",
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

    headerSpacer: {
        width: 42,
    },

    headerTitle: {
        flex: 1,
        fontSize: 22,
        fontWeight: "800",
        textAlign: "center",
        color: colors.text,
    },

    content: {
        padding: 20,
        paddingBottom: 36,
        gap: 18,
    },

    hero: {
        backgroundColor: colors.primarySoft,
        padding: 22,
        borderRadius: 24,
        gap: 16,
    },

    dateRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
    },

    dateText: {
        flex: 1,
        fontSize: 14,
        fontWeight: "600",
        color: colors.primaryDark,
    },

    entryTitle: {
        fontSize: 26,
        fontWeight: "800",
        color: colors.text,
    },

    moodCard: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: colors.surface,
        borderRadius: 14,
        paddingVertical: 9,
        paddingHorizontal: 14,
        gap: 8,
    },

    moodEmoji: {
        fontSize: 24,
    },

    moodLabel: {
        fontSize: 14,
        fontWeight: "600",
        color: colors.primaryDark,
    },

    actions: {
        flexDirection: "row",
        gap: 12,
    },

    actionButton: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 48,
        borderRadius: 14,
        padding: 12,
        gap: 8,
    },

    editButton: {
        backgroundColor: colors.primarySoft,
    },

    editText: {
        color: colors.primaryDark,
        fontSize: 14,
        fontWeight: "700",
    },

    deleteButton: {
        backgroundColor: "#FFF1F1",
    },

    deleteText: {
        color: "#B43B3B",
        fontSize: 14,
        fontWeight: "600",
    },

    disabledButton: {
        opacity: 0.5,
    },

    readingCard: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 20,
        padding: 20,
        gap: 20,
    },

    entryContent: {
        fontSize: 16,
        lineHeight: 28,
        color: colors.text,
    },

    counterRow: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingTop: 15,
        gap: 10,
    },

    helperText: {
        fontSize: 12,
        lineHeight: 19,
        color: colors.muted,
    },

    metadata: {
        paddingHorizontal: 5,
        gap: 5,
    },

    privacyNotice: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: colors.primarySoft,
        padding: 15,
        borderRadius: 15,
        gap: 10,
    },

    privacyText: {
        flex: 1,
        fontSize: 12,
        lineHeight: 19,
        color: colors.primaryDark,
    },

    center: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        gap: 18,
    },

    title: {
        fontSize: 19,
        fontWeight: "700",
        textAlign: "center",
        color: colors.text,
    },

    primaryButton: {
        backgroundColor: colors.primary,
        borderRadius: 14,
        paddingVertical: 13,
        paddingHorizontal: 20,
    },

    primaryButtonText: {
        color: "#FFFFFF",
        fontWeight: "700",
        fontSize: 14,
    },

    errorCard: {
        backgroundColor: "#FFF1F1",
        padding: 16,
        borderRadius: 14,
        gap: 12,
    },
});