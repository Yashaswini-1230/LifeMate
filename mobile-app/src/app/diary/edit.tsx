import { useLocalSearchParams } from "expo-router";
import DiaryEditorScreen from "../../components/diary/DiaryEditorScreen";

export default function EditDiaryScreen() {
  const { id } = useLocalSearchParams<{
    id?: string;
  }>();

  return (
    <DiaryEditorScreen
      mode="edit"
      entryId={
        typeof id === "string" ? id : undefined
      }
    />
  );
}