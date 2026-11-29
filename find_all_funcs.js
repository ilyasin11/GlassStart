const fs = require('fs');
const c = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
const lines = c.split('\n');

// Search for all function declarations
for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();
  if (line.startsWith('function ') || line.startsWith('const ') || line.startsWith('let ') || line.startsWith('var ')) {
    if (line.includes('openEditModal') || line.includes('renderList') || line.includes('updateLogoPreview') || line.includes('closeModal') || line.includes('showError') || line.includes('hideError') || line.includes('validateUrl')) {
      console.log(`Line ${i+1}: ${line.substring(0, 120)}`);
    }
  }
}