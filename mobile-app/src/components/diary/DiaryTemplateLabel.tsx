import { View, Text, StyleSheet } from "react-native";
import { PenLine, Sun, Heart, Trophy, CloudSun, BookOpen } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { getDiaryTemplate } from "../../constants/diaryTemplates";
import { colors } from "../../theme/colors";

const icons = { free: PenLine, "daily-reflection": Sun, gratitude: Heart, achievements: Trophy, "emotional-reflection": CloudSun };
export default function DiaryTemplateLabel({ id, showPurpose = false }: { id: string | null; showPurpose?: boolean }) {
  const { t } = useTranslation();
  const template = getDiaryTemplate(id);
  const Icon = template ? icons[template.id] : BookOpen;
  return <View style={styles.container}>
    <View style={styles.row}><Icon size={16} color={colors.primaryDark} />
      <Text style={styles.label}>{template ? t(`diary.templates.${template.id}.label`, { defaultValue: template.label }) : t("diary.templates.legacy", { defaultValue: "Other writing style" })}</Text>
    </View>
    {showPurpose && template && <Text style={styles.purpose}>{t(`diary.templates.${template.id}.purpose`, { defaultValue: template.purpose })}</Text>}
  </View>;
}
const styles = StyleSheet.create({ container: { gap: 4 }, row: { flexDirection: "row", alignItems: "center", gap: 6 }, label: { flexShrink: 1, color: colors.primaryDark, fontSize: 13, fontWeight: "600" }, purpose: { color: colors.muted, fontSize: 13, lineHeight: 19 } });
