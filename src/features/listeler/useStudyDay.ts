import { useEffect, useState } from "react";
import { studyDayStart } from "./entries";

const studyDayEnd = () => studyDayStart(Date.now()) + 86_400_000;

export function useStudyDayEnd(): number {
  const [dayEnd, setDayEnd] = useState(studyDayEnd);
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "visible") setDayEnd(studyDayEnd());
    };
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return dayEnd;
}
