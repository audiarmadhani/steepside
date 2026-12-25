/** 1:52.30. Rounds down, as a stopwatch does. */
export const clock = (t: number) => { const c = Math.floor(t * 100 + 1e-6); return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, "0")}`; };
