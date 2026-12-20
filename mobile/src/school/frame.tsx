import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { loadView, schoolArea, type Area } from "../api/school";
import { useSchool } from "../auth/session";

/**
 * The school's frame, as the website's school layout and sidebar show it:
 * the school, the person's role in it, the features offered to them, the
 * school's own wording ("class" or "level", "subject" or "module") and the
 * website's labels for every value. Loaded once per school and on reload.
 */

export type Labels = Record<string, Record<string, string>>;

export type Wording = {
  class: string;
  classes: string;
  Class: string;
  Classes: string;
  classTeacher: string;
  ClassTeacher: string;
  headTeacher: string;
  HeadTeacher: string;
  subject: string;
  subjects: string;
  Subject: string;
  Subjects: string;
  level: string;
  levels: string;
  Level: string;
  Levels: string;
  aLevel: string;
  aClass: string;
  aSubject: string;
  isTvet: boolean;
};

export type Frame = {
  school: {
    id: string;
    name: string;
    category: string;
    type: string | null;
    residency: string;
    location: string;
    logoPublicId: string | null;
    phone: string | null;
    email: string | null;
    postalAddress?: string | null;
  };
  user: { id: string; name: string };
  role: "SCHOOL_ADMIN" | "STAFF" | "SYSTEM_MONITOR";
  isMonitor: boolean;
  wording: Wording;
  levels: string[];
  sections: string[];
  features: { key: string; name: string; description: string }[];
  settings: boolean;
  academicYear: { id: string; name: string; isCurrent?: boolean } | null;
  term: { id: string; name: string; startDate: string; endDate: string } | null;
  cloudinaryCloudName: string | null;
  labels: Labels;
};

type FrameState = {
  frame: Frame | null;
  error: string | null;
  area: Area;
  reload: () => Promise<void>;
};

const FrameContext = createContext<FrameState | null>(null);

export function FrameProvider({ children }: { children: ReactNode }) {
  const school = useSchool();
  const area = useMemo(() => schoolArea(school.id), [school.id]);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setFrame(await loadView<Frame>(area, "school"));
      setError(null);
    } catch (caught) {
      setError((caught as Error).message);
    }
  }, [area]);

  useEffect(() => {
    setFrame(null);
    void reload();
  }, [reload]);

  const value = useMemo(() => ({ frame, error, area, reload }), [frame, error, area, reload]);

  return <FrameContext.Provider value={value}>{children}</FrameContext.Provider>;
}

export function useFrame(): FrameState {
  const state = useContext(FrameContext);

  if (!state) {
    throw new Error("useFrame must be used inside FrameProvider");
  }

  return state;
}

/** A label from the website's lists, or the value itself when it has none. */
export function label(frame: Frame | null, list: string, value: string | null | undefined) {
  if (!value) return "";

  return frame?.labels[list]?.[value] ?? value;
}

/** The address of a Cloudinary photo, square and small. */
export function photoUrl(frame: Frame | null, publicId: string | null | undefined, size = 160) {
  if (!publicId || !frame?.cloudinaryCloudName) return null;

  return `https://res.cloudinary.com/${frame.cloudinaryCloudName}/image/upload/c_fill,g_face,w_${size},h_${size},f_auto,q_auto/${publicId}`;
}
