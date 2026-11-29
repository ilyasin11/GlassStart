const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
const lines = c.split('\n');

let braceStack = [];
let lineNum = 0;

for (const line of lines) {
  lineNum++;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '{') {
      console.log(`Line ${lineNum}: OPEN brace`);
      // Print context
      const ctx = lines[lineNum-1].trim().substring(0, 80);
      console.log(`  Context: ${ctx}`);
    } else if (ch === '}') {
      console.log(`Line ${lineNum}: CLOSE brace`);
      const ctx = lines[lineNum-1].trim().substring(0, 80);
      console.log(`  Context: ${ctx}`);
    }
  }
}