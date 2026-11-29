const fs = require('fs');
const code = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8');
// Check for basic syntax issues
try {
  // Wrap in async function to allow top-level await
  eval(`(async () => { ${code} })()`);
  console.log('OK');
} catch (e) {
  console.log('ERROR:', e.message);
  console.log('Stack:', e.stack);
}