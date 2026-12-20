"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
          // A neutral card with the status in the icon and a coloured edge:
          // token colours, so they hold 4.5:1 in both themes.
          success: "[&_[data-icon]]:text-success-strong",
          info: "[&_[data-icon]]:text-info-strong",
          warning: "border-l-4 !border-l-warning [&_[data-icon]]:text-warning-strong",
          error: "border-l-4 !border-l-danger [&_[data-icon]]:text-danger-strong",
          closeButton: "!size-6 pointer-coarse:!size-8",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
