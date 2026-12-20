"use client";

import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * `signOut` talks to the auth route directly, so no SessionProvider is needed
 * anywhere in the tree — the rest of the app stays server-rendered.
 */
export function SignOutButton({
  className,
  variant = "ghost",
  label = "Sign out",
}: {
  className?: string;
  variant?: "ghost" | "outline" | "secondary";
  label?: string;
}) {
  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      className={cn(className)}
      onClick={() => signOut({ callbackUrl: "/login" })}
    >
      <LogOut />
      {label}
    </Button>
  );
}
