import type { ButtonHTMLAttributes, HTMLAttributes } from "react";

// ── ARIA Roles for Music Components ──────────────────────────────────────────

/**
 * ARIA roles and labels for music components:
 * - Piano keyboard: role="group" with labeled keys
 * - Fretboard: role="grid" with cell labels
 * - Timeline: a labeled group without continuous live announcements
 * - Drum sequencer: role="grid" with step labels
 */

export function getPianoKeyProps(
  note: string,
  octave: number,
  isBlack: boolean,
  isActive: boolean
): ButtonHTMLAttributes<HTMLButtonElement> {
  return {
    role: "button",
    "aria-label": `${note}${octave}${isBlack ? " (black key)" : " (white key)"}`,
    "aria-pressed": isActive,
    tabIndex: 0,
  };
}

export function getPianoKeyboardProps(): HTMLAttributes<HTMLDivElement> {
  return {
    role: "group",
    "aria-label": "Piano keyboard",
  };
}

export function getFretboardProps(
  instrument: string,
  tuning: string
): HTMLAttributes<HTMLDivElement> {
  return {
    role: "grid",
    "aria-label": `${instrument} fretboard (${tuning} tuning)`,
  };
}

export function getFretCellProps(
  string: number,
  fret: number,
  note: string,
  isActive: boolean
): ButtonHTMLAttributes<HTMLButtonElement> {
  return {
    role: "gridcell",
    "aria-label": `String ${string + 1}, fret ${fret}: ${note}`,
    "aria-pressed": isActive,
    tabIndex: isActive ? 0 : -1,
  };
}

export function getTimelineProps(label: string): HTMLAttributes<HTMLDivElement> {
  return {
    role: "group",
    "aria-label": label,
  };
}

export function getDrumGridProps(label: string): HTMLAttributes<HTMLDivElement> {
  return {
    role: "grid",
    "aria-label": label,
  };
}

export function getDrumStepProps(
  label: string,
  isActive: boolean,
  isFocusable: boolean,
): ButtonHTMLAttributes<HTMLButtonElement> {
  return {
    "aria-label": label,
    "aria-pressed": isActive,
    tabIndex: isFocusable ? 0 : -1,
  };
}

export function getGridPositionAfterArrowKey(
  position: { row: number; column: number },
  key: string,
  rowCount: number,
  columnCount: number,
): { row: number; column: number } | null {
  if (rowCount < 1 || columnCount < 1) return null;

  const next = { ...position };
  switch (key) {
    case "ArrowUp":
      next.row -= 1;
      break;
    case "ArrowDown":
      next.row += 1;
      break;
    case "ArrowLeft":
      next.column -= 1;
      break;
    case "ArrowRight":
      next.column += 1;
      break;
    default:
      return null;
  }

  return {
    row: Math.max(0, Math.min(rowCount - 1, next.row)),
    column: Math.max(0, Math.min(columnCount - 1, next.column)),
  };
}

export function getProgressionListProps(
  chordCount: number
): HTMLAttributes<HTMLUListElement> {
  return {
    role: "list",
    "aria-label": `Chord progression (${chordCount} chords)`,
  };
}

export function getChordButtonProps(
  chord: string,
  index: number,
  isActive: boolean
): ButtonHTMLAttributes<HTMLButtonElement> {
  return {
    role: "button",
    "aria-label": `Chord ${index + 1}: ${chord}`,
    "aria-pressed": isActive,
    tabIndex: 0,
  };
}
