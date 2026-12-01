import { useEffect, useState } from "react";
import styles from "./Library.module.css";

export function Cover({
  image,
  title,
  lang,
  isLarge = false,
  remote,
}: {
  image?: Blob;

  remote?: string | null;
  title: string;

  lang?: string | undefined;
  isLarge?: boolean;
}) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setSrc(url);
    return () => {
      URL.revokeObjectURL(url);
      setSrc(undefined);
    };
  }, [image]);
  const [isRemoteBroken, setRemoteBroken] = useState(false);
  if (src) return <img src={src} alt="" className={styles.coverImage} />;
  if (remote && !isRemoteBroken) {
    return (
      <img
        src={remote}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={styles.coverImage}
        onError={() => setRemoteBroken(true)}
      />
    );
  }
  return (
    <span
      className={`serif ${isLarge ? "title-small" : "title-large"} ${styles.typeCover}`}
      lang={lang}
      aria-hidden="true"
    >
      {isLarge ? title : Array.from(title.trim())[0]?.toLocaleUpperCase("tr")}
    </span>
  );
}
