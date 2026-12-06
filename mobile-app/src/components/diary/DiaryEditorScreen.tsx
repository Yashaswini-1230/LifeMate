import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import {
  useRouter,
  useNavigation,
} from "expo-router";

import { usePreventRemove } from "expo-router";
import { useTranslation } from "react-i18next";

import DateTimePicker from
  "@react-native-community/datetimepicker";

import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react-native";

import { auth } from "../../lib/firebase";
import { colors } from "../../theme/colors";

import {
  usePreferences,
} from "../../context/PreferencesContext";

import {
  createDiaryEntry,
  getDiaryEntryById,
  updateDiaryEntry,
} from "../../lib/diaryStorage";

import type {
  DiaryMood,
  DiaryEntry,
} from "../../types/diary";

const MOODS: {
  value: DiaryMood;
  emoji: string;
  label: string;
}[] = [
    {
      value: "happy",
      emoji: "😊",
      label: "Happy",
    },
    {
      value: "calm",
      emoji: "😌",
      label: "Calm",
    },
    {
      value: "neutral",
      emoji: "😐",
      label: "Neutral",
    },
    {
      value: "sad",
      emoji: "😔",
      label: "Sad",
    },
    {
      value: "stressed",
      emoji: "😣",
      label: "Stressed",
    },
  ];

// Store calendar dates without UTC conversion.
function toLocalDateString(date: Date): string {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    date.getDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

type EditorScreenProps =
  | { mode: "create" }
  | { mode: "edit"; entryId?: string };

export default function DiaryEditorScreen(
  props: EditorScreenProps
) {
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

          <Text style={styles.heading}>
            {t("diary.unavailable", {
              defaultValue: "Diary is unavailable",
            })}
          </Text>

          <Pressable
            style={styles.saveButton}
            onPress={goBack}
          >
            <Text style={styles.saveButtonText}>
              {t("common.back", {
                defaultValue: "Go back",
              })}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (props.mode === "edit") {
    return (
      <DiaryEditLoader
        key={`${uid}:${props.entryId ?? ""}`}
        uid={uid}
        entryId={props.entryId}
        onBack={goBack}
      />
    );
  }

  return (
    <DiaryWritingForm
      key={uid}
      uid={uid}
    />
  );
}

function DiaryEditLoader({
  uid,
  entryId,
  onBack,
}: {
  uid: string;
  entryId?: string;
  onBack: () => void;
}) {
  const { t } = useTranslation();

  const [entry, setEntry] =
    useState<DiaryEntry | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [attempt, setAttempt] =
    useState(0);

  useEffect(() => {
    let active = true;

    const isCurrent = () =>
      active &&
      auth.currentUser?.uid === uid;

    const load = async () => {
      setLoading(true);
      setError("");
      setEntry(null);

      try {
        if (
          typeof entryId !== "string" ||
          !entryId.trim()
        ) {
          if (isCurrent()) {
            setError("missing");
          }
          return;
        }

        const result =
          await getDiaryEntryById(
            uid,
            entryId
          );

        if (!isCurrent()) return;

        if (!result) {
          setError("missing");
          return;
        }

        setEntry(result);
      } catch {
        if (isCurrent()) {
          setError("load");
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [uid, entryId, attempt]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color={colors.primary}
          />

          <Text style={styles.helperText}>
            {t("diary.loadingEntry", {
              defaultValue: "Loading entry...",
            })}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!entry) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <LockKeyhole
            size={40}
            color={colors.primary}
          />

          <Text style={styles.heading}>
            {error === "missing"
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
              style={styles.saveButton}
              onPress={() =>
                setAttempt((value) => value + 1)
              }
            >
              <Text style={styles.saveButtonText}>
                {t("common.retry", {
                  defaultValue: "Try again",
                })}
              </Text>
            </Pressable>
          )}

          <Pressable
            style={styles.saveButton}
            onPress={onBack}
          >
            <Text style={styles.saveButtonText}>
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
    <DiaryWritingForm
      key={`${uid}:${entry.id}`}
      uid={uid}
      initialEntry={entry}
    />
  );
}

function DiaryWritingForm({
  uid,
  initialEntry,
}: {
  uid: string;
  initialEntry?: DiaryEntry;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const { t, i18n } = useTranslation();

  const isEditing = initialEntry !== undefined;

  const [title, setTitle] = useState(
    initialEntry?.title ?? ""
  );

  const [content, setContent] = useState(
    initialEntry?.content ?? ""
  );

  const [mood, setMood] =
    useState<DiaryMood | null>(
      initialEntry?.mood ?? null
    );

  const [entryDate, setEntryDate] =
    useState(() => {
      if (!initialEntry) {
        return new Date();
      }

      const [year, month, day] =
        initialEntry.entryDate
          .split("-")
          .map(Number);

      const date = new Date();
      date.setFullYear(year, month - 1, day);
      date.setHours(0, 0, 0, 0);

      return date;
    });

  const initialDate = useRef(
    toLocalDateString(entryDate)
  );

  const [showDatePicker, setShowDatePicker] =
    useState(false);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const busy = useRef(false);
  const saveCompleted = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const wordCount = content.trim()
    ? content.trim().split(/\s+/).length
    : 0;

  const hasChanges =
    title !== (initialEntry?.title ?? "") ||
    content !== (initialEntry?.content ?? "") ||
    mood !== (initialEntry?.mood ?? null) ||
    toLocalDateString(entryDate) !==
    initialDate.current;

  // Protect unsaved content during navigation.
  usePreventRemove(
    !saved && (hasChanges || saving),
    ({ data }) => {
      if (busy.current) {
        return;
      }

      Alert.alert(
        isEditing
          ? t("diary.discardEditTitle", {
            defaultValue: "Discard your changes?",
          })
          : t("diary.discardTitle", {
            defaultValue: "Discard this entry?",
          }),
        t("diary.discardMessage", {
          defaultValue:
            "Your unsaved changes will be lost.",
        }),
        [
          {
            text: t("diary.keepWriting", {
              defaultValue: "Keep writing",
            }),
            style: "cancel",
          },
          {
            text: t("diary.discard", {
              defaultValue: "Discard",
            }),
            style: "destructive",
            onPress: () =>
              navigation.dispatch(data.action),
          },
        ]
      );
    }
  );

  // Navigate only after the save state has updated.
  useEffect(() => {
    if (
      !saved ||
      auth.currentUser?.uid !== uid
    ) {
      return;
    }

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/diary/dashboard");
    }
  }, [saved, router, uid]);

  const handleBack = () => {
    if (busy.current || saved) {
      return;
    }

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/diary/dashboard");
    }
  };

  const handleSave = async () => {
    if (
      busy.current ||
      saveCompleted.current ||
      saved
    ) {
      return;
    }

    if (auth.currentUser?.uid !== uid) {
      setError("session");
      return;
    }

    if (!content.trim()) {
      setError("empty");
      return;
    }

    busy.current = true;
    setSaving(true);
    setError("");

    try {
      const input = {
        title,
        content,
        mood,
        entryDate:
          toLocalDateString(entryDate),
        templateId:
          initialEntry?.templateId ?? null,
      };

      if (initialEntry) {
        await updateDiaryEntry(
          uid,
          initialEntry.id,
          input
        );
      } else {
        await createDiaryEntry(uid, input);
      }
      saveCompleted.current = true;

      if (
        mounted.current &&
        auth.currentUser?.uid === uid
      ) {
        setSaved(true);
      }
    } catch {
      if (
        mounted.current &&
        auth.currentUser?.uid === uid
      ) {
        setError("save");
      }
    } finally {
      busy.current = false;

      if (mounted.current) {
        setSaving(false);
      }
    }
  };

  const errorMessage =
    error === "empty"
      ? t("diary.emptyContentError", {
        defaultValue:
          "Please write something before saving.",
      })
      : error === "session"
        ? t("diary.sessionError", {
          defaultValue:
            "Your session has expired.",
        })
        : t("diary.saveError", {
          defaultValue:
            "Unable to confirm the save. Check your diary before trying again.",
        });

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : undefined
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={handleBack}
            disabled={saving || saved}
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
            {isEditing
              ? t("diary.editEntry", {
                defaultValue: "Edit entry",
              })
              : t("diary.newEntry", {
                defaultValue: "New entry",
              })}

          </Text>

          <Pressable
            style={[
              styles.saveButton,
              (saving || saved) &&
              styles.disabledButton,
            ]}
            onPress={handleSave}
            disabled={saving || saved}
            accessibilityRole="button"
          >
            {saving ? (
              <ActivityIndicator
                size="small"
                color="#FFFFFF"
              />
            ) : (
              <Text style={styles.saveButtonText}>
                {isEditing
                  ? t("diary.saveChanges", {
                    defaultValue: "Save changes",
                  })
                  : t("common.save", {
                    defaultValue: "Save",
                  })}
              </Text>
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Date selection */}
          <Pressable
            style={styles.dateCard}
            disabled={saving || saved}
            onPress={() =>
              setShowDatePicker(true)
            }
            accessibilityRole="button"
          >
            <CalendarDays
              size={22}
              color={colors.primaryDark}
            />

            <Text style={styles.dateText}>
              {entryDate.toLocaleDateString(
                i18n.language,
                {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }
              )}
            </Text>

            <ChevronDown
              size={19}
              color={colors.primaryDark}
            />
          </Pressable>

          {showDatePicker && (
            <DateTimePicker
              value={entryDate}
              mode="date"
              display="default"
              maximumDate={new Date()}
              onChange={(event, selectedDate) => {
                setShowDatePicker(false);

                if (
                  event.type === "set" &&
                  selectedDate
                ) {
                  setEntryDate(selectedDate);
                }
              }}
            />
          )}

          {/* Optional mood */}
          <View style={styles.section}>
            <Text style={styles.heading}>
              {t("diary.moodQuestion", {
                defaultValue:
                  "How are you feeling today?",
              })}
            </Text>

            <Text style={styles.helperText}>
              {t("diary.moodOptional", {
                defaultValue:
                  "Optional. Tap again to deselect.",
              })}
            </Text>

            <View style={styles.moodContainer}>
              {MOODS.map((item) => {
                const selected =
                  mood === item.value;

                return (
                  <Pressable
                    key={item.value}
                    disabled={saving || saved}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected,
                    }}
                    onPress={() =>
                      setMood(
                        selected
                          ? null
                          : item.value
                      )
                    }
                    style={[
                      styles.moodCard,
                      selected &&
                      styles.selectedMood,
                    ]}
                  >
                    <Text style={styles.moodEmoji}>
                      {item.emoji}
                    </Text>

                    <Text
                      style={[
                        styles.moodLabel,
                        selected &&
                        styles.selectedMoodLabel,
                      ]}
                    >
                      {t(
                        `diary.moods.${item.value}`,
                        {
                          defaultValue: item.label,
                        }
                      )}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Optional title */}
          <View style={styles.section}>
            <Text style={styles.heading}>
              {t("diary.entryTitle", {
                defaultValue: "Title",
              })}
            </Text>

            <TextInput
              style={styles.titleInput}
              value={title}
              editable={!saving && !saved}
              onChangeText={setTitle}
              placeholder={t(
                "diary.titlePlaceholder",
                {
                  defaultValue:
                    "Give your entry a title (optional)",
                }
              )}
              placeholderTextColor={colors.muted}
              autoCapitalize="sentences"
            />
          </View>

          {/* Free writing */}
          <View style={styles.section}>
            <Text style={styles.heading}>
              {t("diary.yourThoughts", {
                defaultValue: "Your thoughts",
              })}
            </Text>

            <View style={styles.editorCard}>
              <TextInput
                style={styles.editor}
                value={content}
                editable={!saving && !saved}
                onChangeText={(value) => {
                  setContent(value);

                  if (error === "empty") {
                    setError("");
                  }
                }}
                placeholder={t(
                  "diary.contentPlaceholder",
                  {
                    defaultValue:
                      "Write whatever is on your mind...",
                  }
                )}
                placeholderTextColor={colors.muted}
                multiline
                textAlignVertical="top"
                autoCapitalize="sentences"
                autoCorrect
              />

              <View style={styles.counterRow}>
                <Text style={styles.counterText}>
                  {t("diary.wordCount", {
                    defaultValue:
                      "{{count}} words",
                    count: wordCount,
                  })}
                </Text>

                <Text style={styles.counterText}>
                  {t("diary.characterCount", {
                    defaultValue:
                      "{{count}} characters",
                    count: content.length,
                  })}
                </Text>
              </View>
            </View>
          </View>

          {/* Validation errors */}
          {error !== "" && (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>
                {errorMessage}
              </Text>
            </View>
          )}

          {/* Privacy information */}
          <View style={styles.privacyCard}>
            <ShieldCheck
              size={22}
              color={colors.primaryDark}
            />

            <View style={styles.privacyDetails}>
              <Text style={styles.privacyTitle}>
                {t("diary.encryptedStorage", {
                  defaultValue:
                    "Encrypted local storage",
                })}
              </Text>

              <Text
                style={styles.privacyDescription}
              >
                {t(
                  "diary.editorPrivacyNotice",
                  {
                    defaultValue:
                      "Your entry is stored on this device. Privacy lock is under development. Use test data only.",
                  }
                )}
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  keyboardContainer: {
    flex: 1,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 10,
  },

  backButton: {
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
    fontSize: 22,
    fontWeight: "800",
    color: colors.text,
  },

  saveButton: {
    minWidth: 76,
    minHeight: 42,
    borderRadius: 13,
    backgroundColor: colors.primary,
    paddingHorizontal: 17,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },

  saveButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },

  disabledButton: {
    opacity: 0.6,
  },

  content: {
    padding: 20,
    paddingBottom: 36,
    gap: 23,
  },

  dateCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.primarySoft,
    padding: 17,
    borderRadius: 17,
    gap: 12,
  },

  dateText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: colors.primaryDark,
  },

  section: {
    gap: 11,
  },

  heading: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
  },

  helperText: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 18,
  },

  moodContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  moodCard: {
    flexGrow: 1,
    flexBasis: 56,
    minHeight: 78,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    gap: 7,
  },

  selectedMood: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },

  moodEmoji: {
    fontSize: 26,
  },

  moodLabel: {
    fontSize: 11,
    color: colors.muted,
    textAlign: "center",
  },

  selectedMoodLabel: {
    color: colors.primaryDark,
    fontWeight: "700",
  },

  titleInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 15,
    fontSize: 15,
    color: colors.text,
  },

  editorCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 16,
  },

  editor: {
    minHeight: 260,
    fontSize: 16,
    lineHeight: 26,
    color: colors.text,
    padding: 0,
  },

  counterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 13,
    marginTop: 15,
    gap: 8,
  },

  counterText: {
    fontSize: 11,
    color: colors.muted,
  },

  errorCard: {
    backgroundColor: "#FFF1F1",
    borderRadius: 14,
    padding: 15,
  },

  errorText: {
    color: "#B43B3B",
    fontSize: 13,
    lineHeight: 20,
  },

  privacyCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: colors.primarySoft,
    borderRadius: 17,
    padding: 16,
    gap: 12,
  },

  privacyDetails: {
    flex: 1,
    gap: 5,
  },

  privacyTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primaryDark,
  },

  privacyDescription: {
    fontSize: 12,
    lineHeight: 19,
    color: colors.text,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 20,
  },
});