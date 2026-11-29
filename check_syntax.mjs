import { readFileSync } from 'fs';
const code = readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
try {
  new Function(code);
  console.log('OK');
} catch (e) {
  console.log('ERROR:', e.message);
  console.log('Line:', e.lineNumber);
}