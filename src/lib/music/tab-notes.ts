export const DEFAULT_TAB_NOTES = `0.6 1.6 3.6 0.5 2.5 3.5 0.4 2.4 |
3.4 0.3 2.3 0.2 1.2 3.2 0.1 1.1 |
3.1`;

export function tabNotesToAlphaTex(notes: string, title: string): string {
  const bars = notes.split("|").map((bar) => bar.trim());
  if (bars.every((bar) => bar.length === 0)) {
    throw new Error("Enter at least one fret.string note.");
  }

  const normalizedBars = bars
    .filter((bar) => bar.length > 0)
    .map((bar) =>
      bar.split(/\s+/).map((note) => {
        const match = /^(\d{1,2})\.([1-6])$/.exec(note);
        const fret = match ? Number(match[1]) : Number.NaN;
        if (!match || fret > 36) {
          throw new Error(`Invalid note "${note}". Use fret.string, such as 0.6.`);
        }
        return note;
      }).join(" "),
    );

  const safeTitle = title.replace(/[\r\n"\\]/g, " ").trim() || "New Tab";
  return `\\title "${safeTitle}"\n.\n:4 ${normalizedBars.join(" | ")}`;
}

export function tabTitleToAlphaTexFileName(title: string): string {
  const safeTitle = title
    .normalize("NFKC")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .slice(0, 200);
  return `${safeTitle || "tab"}.atex`;
}
