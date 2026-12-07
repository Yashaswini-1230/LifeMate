import DiaryTemplateLabel from "./DiaryTemplateLabel";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { Check, Lightbulb } from "lucide-react-native";
import { DIARY_TEMPLATES } from "../../constants/diaryTemplates";
import { colors } from "../../theme/colors";

type Props = { value: string | null; onChange: (value: string | null) => void; disabled?: boolean };

export default function DiaryTemplateSelector({ value, onChange, disabled = false }: Props) {
  const { t } = useTranslation();
  const selected = DIARY_TEMPLATES.find(item => item.id === (value ?? "free"));
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{t("diary.templates.heading", { defaultValue: "Choose your writing style" })}</Text>
      <Text style={styles.hint}>{t("diary.templates.optional", { defaultValue: "Optional — write freely or use a little inspiration." })}</Text>
      <View style={styles.grid}>
        {DIARY_TEMPLATES.map(item => {
          const active = selected?.id === item.id;
          return (
            <Pressable key={item.id} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: active, disabled }} onPress={() => onChange(item.id === "free" ? null : item.id)} style={[styles.option, active && styles.active, disabled && styles.disabled]}>
              <View style={{ flex: 1 }}><DiaryTemplateLabel id={item.id} /></View>
              {active && <Check size={18} color={colors.primaryDark} />}
            </Pressable>
          );
        })}
      </View>
      {!selected && <Text style={styles.hint}>{t("diary.templates.unknown", { defaultValue: "Previous writing style retained. Choose a new style to change it." })}</Text>}
      {selected && <DiaryTemplateLabel id={selected.id} showPurpose />}
      {!!selected?.prompts.length && (
        <View style={styles.prompts}>
          <View style={styles.promptHeading}><Lightbulb size={18} color={colors.primaryDark} /><Text style={styles.heading}>{t("diary.templates.inspiration", { defaultValue: "Writing inspiration" })}</Text></View>
          {selected.prompts.map((prompt, index) => <Text key={index} style={styles.prompt}>• {t(`diary.templates.${selected.id}.prompt${index + 1}`, { defaultValue: prompt })}</Text>)}
          <Text style={styles.hint}>{t("diary.templates.guidance", { defaultValue: "Use these prompts or write in your own way. Your existing text stays unchanged." })}</Text>
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  section: { gap: 10, marginBottom: 16 },
  heading: { fontSize: 16, fontWeight: "700", color: colors.text },
  hint: { fontSize: 13, lineHeight: 19, color: colors.muted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { flexGrow: 1, flexBasis: "45%", minHeight: 54, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", gap: 8 },
  active: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  disabled: { opacity: 0.6 },
  label: { flex: 1, fontSize: 14, fontWeight: "600", color: colors.text },
  prompts: { backgroundColor: colors.primarySoft, padding: 14, borderRadius: 16, gap: 8 },
  promptHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  prompt: { fontSize: 14, lineHeight: 21, color: colors.text },
});
