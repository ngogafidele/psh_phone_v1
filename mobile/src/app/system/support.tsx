import { useEffect, useState } from "react";
import { Alert } from "react-native";

import { runAction, runUploadAction, SYSTEM, useView } from "../../api/school";
import { fmtDateTime } from "../../lib/format";
import { Chat, clientKey, type ChatThread } from "../../school/chat";
import { Button, Notice, Screen } from "../../ui/components";
import { quickAction } from "../../ui/forms";
import { Badge, Body, Row, Section, Spinner } from "../../ui/kit";

type ChatRow = {
  id: string;
  school: { id: string; name: string };
  userName: string;
  role: string;
  latest: { fromMonitor: boolean; preview: string } | null;
  latestAt: string | null;
  waitingSince: string | null;
  unread: number;
};
type Data = { chats: ChatRow[]; chat: ChatRow | null; thread: ChatThread | null };

/** The Help inbox: every school's chat with the team; open one to answer it or mark it done. */
export default function SupportInbox() {
  const [chatId, setChatId] = useState<string | null>(null);
  const { data, error, reload } = useView<Data>(SYSTEM, "support", chatId ? { chat: chatId } : {});

  useEffect(() => {
    if (!chatId || !data?.thread || data.chat?.id !== chatId) return;
    const lastFromSchool = [...data.thread.messages].reverse().find((message) => !message.fromMonitor);
    if (data.thread.unread > 0 && lastFromSchool) void runAction(SYSTEM, "support.markRead", { args: { chatId, messageId: lastFromSchool.id } });
  }, [chatId, data]);

  useEffect(() => {
    const timer = setInterval(() => void reload(), 15000);
    return () => clearInterval(timer);
  }, [reload]);

  if (error) {
    return (
      <Screen>
        <Notice tone="error">{error.message}</Notice>
      </Screen>
    );
  }

  if (!data) return <Spinner />;

  if (chatId && data.chat && data.thread) {
    const chat = data.chat;
    const lastFromSchool = [...data.thread.messages].reverse().find((message) => !message.fromMonitor);

    return (
      <Screen>
        <Button label="‹ All chats" variant="secondary" onPress={() => setChatId(null)} />
        <Section title={`${chat.userName}, ${chat.school.name}`} sub={chat.waitingSince ? `Waiting since ${fmtDateTime(chat.waitingSince)}` : "Answered"}>
          <Chat
            area={SYSTEM}
            thread={data.thread}
            mine={(message) => message.fromMonitor}
            onSend={async (body, images) => {
              const result = await runUploadAction(SYSTEM, "support.reply", {
                args: { chatId },
                fields: { body, clientKey: clientKey() },
                files: images.map((picked) => ({ field: "image", picked })),
              });

              if (!result.ok) {
                Alert.alert("Not sent", result.error ?? "The reply could not be sent.");
                return false;
              }

              await reload();
              return true;
            }}
          />
          {chat.waitingSince && lastFromSchool ? (
            <Button
              label="Mark done without answering"
              variant="secondary"
              onPress={async () => {
                if (await quickAction(SYSTEM, "support.markDone", { args: { chatId, messageId: lastFromSchool.id } }, "Marked done.")) await reload();
              }}
            />
          ) : null}
        </Section>
      </Screen>
    );
  }

  return (
    <Screen>
      <Section title="Help inbox" sub="Schools' messages to the Prime School Hub team.">
        {data.chats.length === 0 ? <Body muted>No chats yet.</Body> : null}
        {data.chats.map((chat) => (
          <Row
            key={chat.id}
            title={`${chat.userName}, ${chat.school.name}`}
            lines={[chat.latest ? `${chat.latest.fromMonitor ? "You: " : ""}${chat.latest.preview}` : null, chat.latestAt ? fmtDateTime(chat.latestAt) : null]}
            right={chat.waitingSince ? <Badge tone="warning">{chat.unread > 0 ? `${chat.unread} new` : "Waiting"}</Badge> : undefined}
            onPress={() => setChatId(chat.id)}
          />
        ))}
      </Section>
    </Screen>
  );
}
