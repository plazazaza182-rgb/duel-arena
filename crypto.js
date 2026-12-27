// Замена node:crypto в телефоне: ровно то, что нужно server/matches.js
export const randomBytes = n => ({ toString: () => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('') });
export const randomInt = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
