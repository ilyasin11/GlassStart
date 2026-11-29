import fs from 'fs';
const allLines = fs.readFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', 'utf8').split('\n');

// Find the duplicate function (second occurrence)
let firstFound = false;
let startIdx = -1;
let endIdx = -1;

for (let i = 0; i < allLines.length; i++) {
  if (allLines[i].includes('function renderAiProvidersEditor()')) {
    if (!firstFound) {
      firstFound = true;
    } else {
      startIdx = i;
      break;
    }
  }
}

// Find the end of the duplicate function (next function declaration)
if (startIdx >= 0) {
  for (let i = startIdx + 1; i < allLines.length; i++) {
    if (allLines[i].trim().startsWith('function ')) {
      endIdx = i - 1;
      break;
    }
  }
}

console.log('Duplicate function lines:', startIdx, 'to', endIdx);

if (startIdx >= 0 && endIdx >= 0) {
  const newLines = [
    ...allLines.slice(0, startIdx),
    ...allLines.slice(endIdx + 1)
  ];
  fs.writeFileSync('C:\\Users\\ilyas\\GlassStart\\extension\\js\\widgets\\settings.js', newLines.join('\n'), 'utf8');
  console.log('Removed duplicate, new line count:', newLines.length);
}