const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');

// Find all function definitions and check their braces
const lines = c.split('\n');
let braceStack = [];
let inFunction = false;
let functionStart = 0;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const trimmed = line.trim();
  
  // Detect function declarations
  if (trimmed.startsWith('function ') || trimmed.match(/^\s*(async\s+)?function\s+\w/)) {
    inFunction = true;
    functionStart = i + 1;
  }
  
  // Count braces
  for (const ch of line) {
    if (ch === '{') braceStack.push({line: i+1, char: ch});
    else if (ch === '}') {
      if (braceStack.length === 0) {
        console.log('Extra closing brace at line', i+1);
      } else {
        braceStack.pop();
      }
    }
  }
}

console.log('Remaining open braces:', braceStack.length);
braceStack.forEach(b => console.log('  Unclosed { at line', b.line));