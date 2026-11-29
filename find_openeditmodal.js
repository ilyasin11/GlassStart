const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
const lines = c.split('\n');

// Search for all occurrences of openEditModal
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('openEditModal')) {
    console.log(`Line ${i+1}: ${lines[i].trim().substring(0, 100)}`);
  }
}