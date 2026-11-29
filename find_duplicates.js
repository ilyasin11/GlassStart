const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
const lines = c.split('\n');

const funcLines = {};
for (let i = 0; i < lines.length; i++) {
  const trimmed = lines[i].trim();
  if (trimmed.startsWith('function ')) {
    const match = trimmed.match(/function (\w+)/);
    if (match) {
      const name = match[1];
      if (!funcLines[name]) funcLines[name] = [];
      funcLines[name].push(i + 1);
    }
  }
}

console.log('Function line numbers (duplicates):');
for (const [name, lns] of Object.entries(funcLines)) {
  if (lns.length > 1) {
    console.log(`  ${name}: ${lns.join(', ')}`);
  }
}

// Find openEditModal specifically
const openEditModalLines = [];
for (let i = 0; i < lines.length; i++) {
  if (lines[i].trim().startsWith('function openEditModal(')) {
    openEditModalLines.push(i + 1);
  }
}
console.log('openEditModal at lines:', openEditModalLines);

// Find where renderSync starts
for (let i = 0; i < lines.length; i++) {
  if (lines[i].trim().startsWith('function renderSync(')) {
    console.log('renderSync starts at line:', i + 1);
    break;
  }
}