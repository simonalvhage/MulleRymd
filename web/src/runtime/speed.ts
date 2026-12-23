/** Spelklockan. `speed` > 1 bara i provläget `?snabb=N`, som låter robotspelaren köra spelets händelser fortare:
 *  bildrutor, Lingos milliseconds/ticks, ljud, självspelande flash och filmer går då N gånger fortare. */
export const speed = { factor: 1, now: () => performance.now() * speed.factor };
