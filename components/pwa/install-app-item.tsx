"use client";

import { Download } from "lucide-react";
import { useSyncExternalStore } from "react";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  getInstallState,
  getServerInstallState,
  promptInstall,
  subscribeInstallState,
} from "@/lib/pwa/install-prompt";
import { toast } from "@/lib/toast";

/**
 * "Install app" in the account menu. On Android and computers it opens the
 * browser's install dialog; on iPhone it says how to add the site from the
 * Share menu. Hidden once the app is installed, or where it cannot be.
 */
export function InstallAppItem() {
  const state = useSyncExternalStore(subscribeInstallState, getInstallState, getServerInstallState);

  if (state === "installed" || state === "unavailable") {
    return null;
  }

  return (
    <DropdownMenuItem
      onClick={async () => {
        if (state === "ios") {
          toast("Add Prime School Hub to your home screen", {
            description: "In Safari, tap the Share button, then Add to Home Screen.",
            duration: 10000,
          });
          return;
        }

        await promptInstall();
      }}
    >
      <Download />
      Install app
    </DropdownMenuItem>
  );
}
