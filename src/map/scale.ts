import { ACCENT } from "../data";

/** Le fond de carte écrit « Ville de Paris », le classeur « Paris ». */
export const key = (s: string) => s.replace("Ville de ", "").normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase();
const STEPS = [2, 4, 6, 8, Infinity];
export const RAMP = ["#d3dcff", "#a3b5ff", "#7890fb", "#4f6ae0", "#3a4bb0"];
export const LABELS = ["under 2 h", "2 to 4 h", "4 to 6 h", "6 to 8 h", "8 h or more"];
export const VOID = "#24242c";
/** Plus c'est proche, plus c'est clair. Le site lui-même porte l'accent. */
export const bin = (h: number) => (h === 0 ? -1 : STEPS.findIndex((s) => h < s));
export const tone = (h: number) => (h === 0 ? ACCENT : RAMP[bin(h)]);
export const hm = (h: number) => { const t = Math.round(h * 60); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")} min`; };
