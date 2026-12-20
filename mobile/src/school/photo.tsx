import * as ImagePicker from "expo-image-picker";
import { Alert } from "react-native";

import { runUploadAction, type Area } from "../api/school";
import { notify } from "../ui/kit";

/**
 * Chooses a photo from the phone and uploads it through the website's own
 * photo action, which checks who may change it, resizes and stores it.
 * The picker crops it square and keeps it small, under the 2 MB limit.
 */
export async function changePhoto(area: Area, kind: "students" | "staff" | "school", ownerId: string, onDone: () => void) {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });

  if (picked.canceled || !picked.assets[0]) return;

  const asset = picked.assets[0];

  try {
    const result = await runUploadAction(area, "photos.upload", {
      file: { field: "photo", picked: { uri: asset.uri, name: asset.fileName ?? "photo.jpg", mimeType: asset.mimeType ?? "image/jpeg" } },
      fields: { kind, ownerId },
    });

    if (!result.ok) {
      Alert.alert("Photo not changed", result.error ?? "That photo could not be used.");
      return;
    }

    notify("Photo changed.");
    onDone();
  } catch (error) {
    Alert.alert("Photo not changed", (error as Error).message);
  }
}
