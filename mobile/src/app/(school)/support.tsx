import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";

import { loadFileJson, runAction, runUploadAction } from "../../api/school";
import { Chat, clientKey, type ChatThread } from "../../school/chat";
import { useFrame } from "../../school/frame";
import { Notice, Screen } from "../../ui/components";
import { Body, Section, Spinner } from "../../ui/kit";

/** Help: the school's chat with Prime School Hub's System Monitors, as the website's Help panel. */
export default function Help() {
  const { frame, area } = useFrame();
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!area) return;

    try {
      const next = await loadFileJson<ChatThread>(area, "support/messages");
      setThread(next);
      setError(null);
      const last = [...next.messages].reverse().find((message) => message.fromMonitor);
      if (next.unread > 0 && last) void runAction(area, "support.markRead", { args: { messageId: last.id } });
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, [area]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), 15000);
      return () => clearInterval(timer);
    }, [load]),
  );

  if (frame?.isMonitor) {
    return (
      <Screen>
        <Notice tone="info">System Monitors answer schools from All schools, under Help inbox.</Notice>
      </Screen>
    );
  }

  return (
    <Screen>
      <Section title="Help" sub="Write to the Prime School Hub team. They answer here; pictures can help.">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {!thread && !error ? <Spinner /> : null}
        {thread && area ? (
          <Chat
            area={area}
            thread={thread}
            mine={(message) => !message.fromMonitor}
            onSend={async (body, images) => {
              const result = await runUploadAction(area, "support.send", {
                fields: { body, clientKey: clientKey(), pagePath: "/phone" },
                files: images.map((picked) => ({ field: "image", picked })),
              });

              if (!result.ok) {
                Alert.alert("Not sent", result.error ?? "The message could not be sent.");
                return false;
              }

              await load();
              return true;
            }}
          />
        ) : null}
        <Body muted>Messages are kept for a while and then cleared. The team sees which school and person wrote.</Body>
      </Section>
    </Screen>
  );
}
