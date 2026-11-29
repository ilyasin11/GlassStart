const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
let braces = 0;
let inString = false;
let stringChar = '';
let escaped = false;
for (let i = 0; i < c.length; i++) {
  const ch = c[i];
  if (inString) {
    if (escaped) { escaped = false; }
    else if (ch === '\\') { escaped = true; }
    else if (ch === stringChar) { inString = false; }
  } else {
    if (ch === '"' || ch === "'" || ch === '`') { inString = true; stringChar = ch; }
    else if (ch === '{') braces++;
    else if (ch === '}') braces--;
  }
  if (braces < 0) { console.log('Negative braces at pos', i); break; }
}
console.log('Final brace count:', braces);