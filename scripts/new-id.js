#!/usr/bin/env node
// Imprime IDs únicos de 22 caracteres (base62, aleatorios con CSPRNG).
// Uso:  node scripts/new-id.js        -> 1 ID
//       node scripts/new-id.js 5      -> 5 IDs
const { randomInt } = require('node:crypto');
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function newId(length = 22) {
  let id = '';
  // randomInt es uniforme (sin sesgo de módulo) y usa el CSPRNG del sistema.
  for (let i = 0; i < length; i++) id += ALPHABET[randomInt(ALPHABET.length)];
  return id;
}

if (require.main === module) {
  const n = Math.max(1, Math.min(100, parseInt(process.argv[2], 10) || 1));
  for (let i = 0; i < n; i++) console.log(newId());
}
module.exports = { newId };
