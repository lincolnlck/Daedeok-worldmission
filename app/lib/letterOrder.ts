import type { ImageItem } from "./imagesCache";

function parts(name: string) {
  const stem = name
    .normalize("NFC")
    .replace(/\.[a-z][a-z0-9]*$/i, "")
    .trim();
  const match =
    stem.match(
      /(?:페이지|page)[ _-]*(\d+)(?:[ _-]*(?:이미지|image)[ _-]*(\d+))?$/i,
    ) ??
    stem.match(/(?:[ _-]+|\()(\d+)\)?$/) ??
    stem.match(/(?<!\d)(\d{1,4})$/);
  const title = match
    ? stem.slice(0, match.index).replace(/[ _-]+$/, "")
    : stem;
  return {
    title,
    page: Number(match?.[1] ?? 0),
    image: Number(match?.[2] ?? 0),
  };
}

function issue(title: string, time: number) {
  const stamp = new Date(time + 9 * 3600000);
  const year = stamp.getUTCFullYear();
  const month = stamp.getUTCMonth() + 1;
  const dated = title.match(
    /(?:^|\D)((?:19|20)\d{2})(?:\s*년\s*|[ ._-]+|(?=\d{2}(?:\D|$)))(1[0-2]|0?[1-9])(?=\D|$)/,
  );
  const single = title.match(/(?:^|\D)(1[0-2]|0?[1-9])\s*월/);
  const m = Number(dated?.[2] ?? single?.[1] ?? month);
  // A December issue uploaded in January belongs to the previous year.
  const y = dated ? Number(dated[1]) : year - Number(m - month > 6);
  return {
    hasMonth: Boolean(dated || single),
    order: y * 12 + m,
    label: dated
      ? y + "년 " + m + "월"
      : single
        ? m + "월"
        : time
          ? year + "." + month + "." + stamp.getUTCDate() + " 등록"
          : "날짜 미상",
  };
}

export function orderLetters<T extends ImageItem>(images: T[]) {
  const groups = new Map<
    string,
    { time: number; pages: { file: T; page: number; image: number }[] }
  >();
  for (const file of images) {
    const time = file.createdAtMs || file.updatedAtMs || 0;
    const { title, page, image } = parts(file.name);
    const day = Math.floor((time + 9 * 3600000) / 86400000);
    const date = issue(title, time);
    const key = title + "|" + (date.hasMonth ? date.order : day);
    const group = groups.get(key) ?? { time, pages: [] };
    group.time = Math.max(group.time, time);
    group.pages.push({ file, page, image });
    groups.set(key, group);
  }
  return Array.from(groups, ([key, group]) => ({
    key,
    ...issue(parts(group.pages[0].file.name).title, group.time),
    time: group.time,
    pages: group.pages
      .sort(
        (a, b) =>
          a.page - b.page ||
          a.image - b.image ||
          a.file.name.localeCompare(b.file.name, "ko", { numeric: true }) ||
          a.file.fileId.localeCompare(b.file.fileId),
      )
      .map((p) => p.file),
  })).sort(
    (a, b) =>
      b.order - a.order || b.time - a.time || a.key.localeCompare(b.key, "ko"),
  );
}
