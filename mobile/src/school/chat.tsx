import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useState } from "react";
import { Alert, Image, Pressable, Text, View } from "react-native";

import { authorizedHeaders } from "../api/client";
import { fileUrl, type Area, type PickedFile } from "../api/school";
import { fmtDateTime } from "../lib/format";
import { Button, Field, Notice } from "../ui/components";
import { colors, space } from "../ui/theme";

export type ChatMessage = { id: string; body: string; fromMonitor: boolean; senderName: string; createdAt: string; pagePath: string | null; images: string[] };
export type ChatThread = { messages: ChatMessage[]; otherReadUpTo: string | null; unread: number };

/** A support picture, fetched with the phone's sign-in (they are private). */
function ChatImage({ area, id }: { area: Area; id: string }) {
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    void authorizedHeaders().then(setHeaders);
  }, []);

  if (!headers) return null;

  return <Image source={{ uri: fileUrl(area, `support/images/${id}`), headers }} style={{ width: 180, height: 180, borderRadius: 8, backgroundColor: colors.border }} resizeMode="cover" accessibilityLabel="Picture" />;
}

/**
 * The Help chat between a school and Prime School Hub's System Monitors, on
 * either side: `mine` says which messages are the reader's own.
 */
export function Chat({
  area,
  thread,
  mine,
  onSend,
  disabled,
}: {
  area: Area;
  thread: ChatThread;
  mine: (message: ChatMessage) => boolean;
  onSend: (body: string, images: PickedFile[]) => Promise<boolean>;
  disabled?: string;
}) {
  const [body, setBody] = useState("");
  const [images, setImages] = useState<PickedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const lastOwn = [...thread.messages].reverse().find(mine);

  const pick = useCallback(async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.5, allowsMultipleSelection: true, selectionLimit: 3 - images.length });
    if (picked.canceled) return;
    setImages((current) => [...current, ...picked.assets.map((asset, index) => ({ uri: asset.uri, name: asset.fileName ?? `picture-${index + 1}.jpg`, mimeType: asset.mimeType ?? "image/jpeg" }))].slice(0, 3));
  }, [images.length]);

  async function send() {
    if (!body.trim() && images.length === 0) return;
    setBusy(true);

    try {
      if (await onSend(body.trim(), images)) {
        setBody("");
        setImages([]);
      }
    } catch (error) {
      Alert.alert("Not sent", (error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space.md }}>
      {thread.messages.length === 0 ? <Text style={{ color: colors.muted }}>No messages yet.</Text> : null}
      {thread.messages.map((message) => {
        const own = mine(message);

        return (
          <View key={message.id} style={{ alignSelf: own ? "flex-end" : "flex-start", maxWidth: "85%", gap: space.xs }}>
            <View style={{ padding: space.md, borderRadius: 12, backgroundColor: own ? colors.primarySoft : colors.surface, borderWidth: 1, borderColor: colors.border, gap: space.sm }}>
              {message.body ? <Text style={{ color: colors.text, fontSize: 15 }}>{message.body}</Text> : null}
              {message.images.map((id) => (
                <ChatImage key={id} area={area} id={id} />
              ))}
            </View>
            <Text style={{ fontSize: 12, color: colors.muted, textAlign: own ? "right" : "left" }}>
              {message.senderName} · {fmtDateTime(message.createdAt)}
              {message.pagePath ? ` · from ${message.pagePath}` : ""}
              {own && message.id === lastOwn?.id && thread.otherReadUpTo && thread.otherReadUpTo >= message.createdAt ? " · Seen" : ""}
            </Text>
          </View>
        );
      })}
      {disabled ? (
        <Notice tone="info">{disabled}</Notice>
      ) : (
        <>
          <Field label="Message" multiline value={body} onChangeText={setBody} placeholder="Write your message" />
          {images.length > 0 ? (
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {images.map((image, index) => (
                <Pressable key={image.uri} onPress={() => setImages((current) => current.filter((_, i) => i !== index))} accessibilityLabel="Remove picture">
                  <Image source={{ uri: image.uri }} style={{ width: 64, height: 64, borderRadius: 6 }} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: space.sm }}>
            {images.length < 3 ? <Button label="Add picture" variant="secondary" onPress={() => void pick()} /> : null}
            <View style={{ flex: 1 }}>
              <Button label="Send" busy={busy} disabled={!body.trim() && images.length === 0} onPress={() => void send()} />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

/** A key for one message, so a retry after a dropped connection is not sent twice. */
export function clientKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
