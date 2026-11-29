const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
const lines = c.split('\n');

// Delete duplicate blocks: lines 867-1352 (0-indexed: 866-1351)
// Keep lines 0-866 (first occurrence) and 1353 onwards (renderSync onwards)

const newLines = [
  ...lines.slice(0, 867),  // Keep up to line 867 (0-indexed 866)
  ...lines.slice(1352)     // Keep from line 1353 onwards (renderSync)
];

fs.writeFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', newLines.join('\n'), 'utf8');
console.log('Fixed: removed duplicate blocks');
console.log('New line count:', newLines.length);