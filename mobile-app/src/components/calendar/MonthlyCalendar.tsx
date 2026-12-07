import {
  View,
  Text,
  Pressable,
  StyleSheet,
} from "react-native";

import {
  ChevronLeft,
  ChevronRight,
} from "lucide-react-native";

import { useTranslation } from "react-i18next";
import { colors } from "../../theme/colors";

type Props = {
  year: number;
  month: number;
  selectedDate: string;
  markedDates: Record<string, number>;
  onSelectDate: (date: string) => void;
  onChangeMonth: (year: number, month: number) => void;
};

export function calendarDateKey(
  year: number,
  month: number,
  day: number
): string {
  return (
    `${String(year).padStart(4, "0")}-` +
    `${String(month).padStart(2, "0")}-` +
    `${String(day).padStart(2, "0")}`
  );
}

export function todayDateKey(): string {
  const now = new Date();

  return calendarDateKey(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  );
}

export default function MonthlyCalendar({
  year,
  month,
  selectedDate,
  markedDates,
  onSelectDate,
  onChangeMonth,
}: Props) {
  const { t, i18n } = useTranslation();

  const today = new Date();
  const todayKey = todayDateKey();

  const firstDate = new Date(2000, 0, 1);
  firstDate.setFullYear(year, month - 1, 1);

  const lastDate = new Date(firstDate);
  lastDate.setMonth(month, 0);

  const firstWeekday = firstDate.getDay();
  const daysInMonth = lastDate.getDate();

  const canGoPrevious =
    year > 1 || month > 1;

  const canGoNext =
    year < today.getFullYear() ||
    (
      year === today.getFullYear() &&
      month < today.getMonth() + 1
    );

  const weekdays = Array.from(
    { length: 7 },
    (_, index) =>
      new Date(2024, 0, 7 + index)
        .toLocaleDateString(i18n.language, {
          weekday: "short",
        })
  );

  const cellCount =
    Math.ceil(
      (firstWeekday + daysInMonth) / 7
    ) * 7;

  const cells = Array.from(
    { length: cellCount },
    (_, index) => {
      const day = index - firstWeekday + 1;

      return day >= 1 && day <= daysInMonth
        ? day
        : null;
    }
  );

  const changeMonth = (direction: number) => {
    if (direction < 0 && !canGoPrevious) return;
    if (direction > 0 && !canGoNext) return;

    const next = new Date(firstDate);
    next.setMonth(next.getMonth() + direction);

    onChangeMonth(
      next.getFullYear(),
      next.getMonth() + 1
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          style={[
            styles.navButton,
            !canGoPrevious && styles.disabled,
          ]}
          disabled={!canGoPrevious}
          onPress={() => changeMonth(-1)}
          accessibilityRole="button"
          accessibilityLabel={t("calendar.previous", {
            defaultValue: "Previous month",
          })}
        >
          <ChevronLeft
            size={22}
            color={colors.primaryDark}
          />
        </Pressable>

        <Text style={styles.monthTitle}>
          {firstDate.toLocaleDateString(
            i18n.language,
            {
              month: "long",
              year: "numeric",
            }
          )}
        </Text>

        <Pressable
          style={[
            styles.navButton,
            !canGoNext && styles.disabled,
          ]}
          disabled={!canGoNext}
          onPress={() => changeMonth(1)}
          accessibilityRole="button"
          accessibilityLabel={t("calendar.next", {
            defaultValue: "Next month",
          })}
        >
          <ChevronRight
            size={22}
            color={colors.primaryDark}
          />
        </Pressable>
      </View>

      <View style={styles.grid}>
        {weekdays.map((day, index) => (
          <View
            key={`weekday-${index}`}
            style={styles.weekdayCell}
          >
            <Text
              style={styles.weekdayText}
              numberOfLines={1}
            >
              {day}
            </Text>
          </View>
        ))}

        {cells.map((day, index) => {
          if (day === null) {
            return (
              <View
                key={`empty-${index}`}
                style={styles.cell}
              />
            );
          }

          const date = calendarDateKey(
            year,
            month,
            day
          );

          const selected =
            date === selectedDate;

          const isToday = date === todayKey;
          const isFuture = date > todayKey;
          const count = markedDates[date] ?? 0;

          return (
            <View key={date} style={styles.cell}>
              <Pressable
                disabled={isFuture}
                onPress={() => onSelectDate(date)}
                accessibilityRole="button"
                accessibilityLabel={`${date}, ${count} entries`}
                accessibilityState={{
                  selected,
                  disabled: isFuture,
                }}
                style={[
                  styles.dayButton,
                  count > 0 && styles.markedDay,
                  isToday && styles.today,
                  selected && styles.selectedDay,
                  isFuture && styles.disabled,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    selected && styles.selectedText,
                  ]}
                >
                  {day}
                </Text>

                <View
                  style={[
                    styles.dot,
                    count > 0 && styles.visibleDot,
                    count > 0 &&
                      selected &&
                      styles.selectedDot,
                  ]}
                />
              </Pressable>
            </View>
          );
        })}
      </View>

      <View style={styles.legend}>
        <View
          style={[
            styles.dot,
            styles.visibleDot,
          ]}
        />

        <Text style={styles.legendText}>
          {t("calendar.markedDates", {
            defaultValue: "Days with saved entries",
          })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 14,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  navButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  monthTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontWeight: "700",
    color: colors.text,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  weekdayCell: {
    width: "14.2857%",
    alignItems: "center",
    paddingVertical: 8,
  },

  weekdayText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },

  cell: {
    width: "14.2857%",
    padding: 2,
    minHeight: 46,
  },

  dayButton: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },

  dayText: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.text,
  },

  markedDay: {
    backgroundColor: colors.primarySoft,
  },

  today: {
    borderColor: colors.primary,
  },

  selectedDay: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },

  selectedText: {
    color: colors.white,
    fontWeight: "700",
  },

  disabled: {
    opacity: 0.35,
  },

  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "transparent",
  },

  visibleDot: {
    backgroundColor: colors.primary,
  },

  selectedDot: {
    backgroundColor: colors.white,
  },

  legend: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },

  legendText: {
    fontSize: 11,
    color: colors.muted,
  },
});