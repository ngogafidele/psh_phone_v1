"use client";

import { Camera, ImageUp, Loader2, Trash2 } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  removeProfilePhotoAction,
  uploadProfilePhotoAction,
} from "@/lib/actions/profile-photos";
import { initials } from "@/lib/format";
import {
  MAX_ORIGINAL_PHOTO_BYTES,
  PHOTO_ENCODING,
  type PhotoOwnerKind,
} from "@/lib/photos";
import { cn } from "@/lib/utils";

/**
 * A person's photo on their profile, or the school's logo — or initials when
 * there is none.
 *
 * For administrators the tile is also the way to change it. Anyone else sees
 * only the picture — the action refuses them too, so hiding the control is a
 * courtesy, not the control.
 */
export function ProfilePhoto({
  schoolId,
  kind,
  ownerId,
  name,
  publicId,
  canEdit,
}: {
  schoolId: string;
  kind: PhotoOwnerKind;
  ownerId: string;
  name: string;
  publicId: string | null;
  canEdit: boolean;
}) {
  const [open, setOpen] = useState(false);
  const copy = wording(kind, name);
  const picture = <PhotoTile kind={kind} name={name} publicId={publicId} />;

  if (!canEdit) {
    return picture;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={publicId ? copy.changeLabel : copy.addLabel}
            className="group/photo relative shrink-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        {picture}
        <span
          aria-hidden
          className="absolute -right-1.5 -bottom-1.5 flex size-7 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-sm transition-transform group-hover/photo:scale-110"
        >
          <Camera className="size-3.5" />
        </span>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{publicId ? copy.changeTitle : copy.addTitle}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        {/* Mounted only while open, so each opening starts with nothing
            chosen and no stale preview. */}
        <PhotoForm
          schoolId={schoolId}
          kind={kind}
          ownerId={ownerId}
          name={name}
          publicId={publicId}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * The school's logo, or its initials, wherever the school is named — the
 * header, the sidebar, the System Monitor's cards. Never editable here; that
 * is the dashboard's job.
 */
export function SchoolLogo({
  name,
  publicId,
  className,
  pixels,
  fallbackClassName,
}: {
  name: string;
  publicId: string | null;
  /** Size and corner classes, e.g. "size-9 rounded-lg". */
  className: string;
  /** The size requested from Cloudinary; twice the CSS size, for sharp screens. */
  pixels: number;
  /** Colours for the initials tile, which differ on the navy sidebar. */
  fallbackClassName?: string;
}) {
  if (publicId) {
    return (
      <CldImage
        src={publicId}
        alt={`${name} logo`}
        width={pixels}
        height={pixels}
        // A logo is shown whole, never cropped to a face like a photo.
        crop="fit"
        className={cn(className, "shrink-0 bg-white object-contain p-0.5 ring-1 ring-border")}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        className,
        "flex shrink-0 items-center justify-center font-semibold",
        fallbackClassName ?? "bg-primary-soft text-primary",
      )}
    >
      {initials(name)}
    </span>
  );
}

function wording(kind: PhotoOwnerKind, name: string) {
  if (kind === "school") {
    return {
      addLabel: `Add a logo for ${name}`,
      changeLabel: `Change ${name}'s logo`,
      addTitle: "Add the school logo",
      changeTitle: "Change the school logo",
      description: `Shown across ${name}'s pages, and to the System Monitor.`,
      fieldLabel: "Logo",
      help: "PNG, JPEG or WebP. Transparency is kept, and the logo is shown whole, never cropped.",
      removeConfirm: `Remove ${name}'s logo? It is deleted from storage, and the school's initials are shown instead.`,
      added: "Logo added.",
      changed: "Logo changed.",
      removed: "Logo removed.",
      remove: "Remove logo",
      upload: "Upload logo",
      save: "Save new logo",
    };
  }

  return {
    addLabel: `Add a photo of ${name}`,
    changeLabel: `Change ${name}'s photo`,
    addTitle: "Add a photo",
    changeTitle: "Change photo",
    description: `Profile photo of ${name}.`,
    fieldLabel: "Photo",
    help: "JPEG, PNG or WebP. It is resized before upload, and centred on the face when shown.",
    removeConfirm: `Remove ${name}'s photo? It is deleted from storage, not just hidden.`,
    added: "Photo added.",
    changed: "Photo changed.",
    removed: "Photo removed.",
    remove: "Remove photo",
    upload: "Upload photo",
    save: "Save new photo",
  };
}

function PhotoTile({
  kind,
  name,
  publicId,
  large = false,
}: {
  kind: PhotoOwnerKind;
  name: string;
  publicId: string | null;
  /** The dialog's preview size rather than the profile's. */
  large?: boolean;
}) {
  const size = large ? "size-40" : "size-20";

  if (kind === "school") {
    return (
      <SchoolLogo
        name={name}
        publicId={publicId}
        className={cn(size, "rounded-xl", large ? "text-4xl" : "text-xl")}
        pixels={large ? 320 : 160}
      />
    );
  }

  if (publicId) {
    return (
      <CldImage
        src={publicId}
        alt={`Photo of ${name}`}
        width={240}
        height={240}
        crop="fill"
        gravity="face"
        className={cn(size, "rounded-xl bg-secondary object-cover")}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        size,
        "flex items-center justify-center rounded-xl bg-primary-soft text-xl font-semibold text-primary",
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Shrinks an image in the browser before it is sent: a phone photo is several
 * megabytes, and nothing here is ever shown larger than a profile tile.
 * Re-encoding also drops the original's metadata, GPS location included,
 * before it leaves the device. Photos become JPEG; logos stay PNG so their
 * transparency survives (see PHOTO_ENCODING).
 */
async function shrinkPhoto(file: File, kind: PhotoOwnerKind): Promise<File> {
  const { mime, maxDimension } = PHOTO_ENCODING[kind];
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("No canvas");
  }

  // JPEG has no transparency; a PNG's clear areas would otherwise go black.
  if (mime === "image/jpeg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, 0.85),
  );

  if (!blob) {
    throw new Error("Could not encode");
  }

  return new File([blob], mime === "image/png" ? "logo.png" : "photo.jpg", {
    type: mime,
  });
}

function PhotoForm({
  schoolId,
  kind,
  ownerId,
  name,
  publicId,
  onDone,
}: {
  schoolId: string;
  kind: PhotoOwnerKind;
  ownerId: string;
  name: string;
  publicId: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const inputId = useId();
  const copy = wording(kind, name);
  const [pending, startTransition] = useTransition();
  const [preparing, setPreparing] = useState(false);
  const [chosen, setChosen] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const previewUrl = useRef<string | null>(null);

  // Releases the preview's memory when the dialog closes.
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );

  async function onChoose(file: File | undefined) {
    setError(null);
    setConfirmRemove(false);

    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }
    setChosen(null);

    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/")) {
      setError("Choose an image file — a JPEG, PNG or WebP.");
      return;
    }

    if (file.size > MAX_ORIGINAL_PHOTO_BYTES) {
      setError("That image is larger than 20 MB. Choose a smaller one.");
      return;
    }

    setPreparing(true);

    try {
      const small = await shrinkPhoto(file, kind);
      const url = URL.createObjectURL(small);
      previewUrl.current = url;
      setChosen({ file: small, url });
    } catch {
      // Typically an iPhone HEIC photo in a browser that cannot decode it.
      setError(
        "This browser cannot read that image's format. Choose a JPEG or PNG, or take a screenshot of it and upload that.",
      );
    } finally {
      setPreparing(false);
    }
  }

  function payload() {
    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("ownerId", ownerId);
    return formData;
  }

  function onUpload() {
    if (!chosen) return;

    const formData = payload();
    formData.set("photo", chosen.file);

    startTransition(async () => {
      const result = await uploadProfilePhotoAction(schoolId, formData);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(publicId ? copy.changed : copy.added);
      onDone();
      router.refresh();
    });
  }

  function onRemove() {
    startTransition(async () => {
      const result = await removeProfilePhotoAction(schoolId, payload());

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(copy.removed);
      onDone();
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-center py-2">
        {chosen ? (
          // A local blob: next/image and Cloudinary have nothing to add.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={chosen.url}
            alt={`New ${kind === "school" ? "logo" : "photo"} of ${name}`}
            className={cn(
              "size-40 rounded-xl",
              kind === "school"
                ? "bg-white object-contain p-0.5 ring-1 ring-border"
                : "bg-secondary object-cover",
            )}
          />
        ) : (
          <PhotoTile kind={kind} name={name} publicId={publicId} large />
        )}
      </div>

      {error ? (
        <Callout tone="danger" role="alert">
          {error}
        </Callout>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor={inputId} className="text-sm font-medium">
          {publicId ? `New ${copy.fieldLabel.toLowerCase()}` : copy.fieldLabel}
        </label>
        <Input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          disabled={pending}
          onChange={(event) => void onChoose(event.target.files?.[0])}
        />
        <p className="text-xs text-muted-foreground">{copy.help}</p>
      </div>

      {confirmRemove ? (
        <div className="space-y-3 rounded-lg border border-danger/25 bg-danger-soft px-3 py-3 text-sm text-danger-strong">
          <p>{copy.removeConfirm}</p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmRemove(false)}
              disabled={pending}
            >
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={onRemove}
              disabled={pending}
            >
              {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              {copy.remove}
            </Button>
          </div>
        </div>
      ) : null}

      <DialogFooter className="sm:justify-between">
        {publicId && !confirmRemove ? (
          <Button
            type="button"
            variant="ghost"
            className="text-danger-strong"
            onClick={() => setConfirmRemove(true)}
            disabled={pending}
          >
            <Trash2 /> {copy.remove}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            onClick={onUpload}
            disabled={!chosen || pending || preparing}
          >
            {pending || preparing ? <Loader2 className="animate-spin" /> : <ImageUp />}
            {publicId ? copy.save : copy.upload}
          </Button>
        </div>
      </DialogFooter>
    </div>
  );
}
