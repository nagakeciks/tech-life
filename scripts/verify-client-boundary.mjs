import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

function filesUnder(relativeDirectory) {
  const absoluteDirectory = path.join(root, relativeDirectory);
  const files = [];
  for (const entry of fs.readdirSync(absoluteDirectory, { withFileTypes: true })) {
    const relativePath = path.join(relativeDirectory, entry.name);
    if (entry.isDirectory()) files.push(...filesUnder(relativePath));
    else files.push(relativePath);
  }
  return files;
}

for (const relativePath of filesUnder('src').filter((file) => /\.(ts|css|html)$/.test(file))) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  if (/from\s+['"][^'"]*(Technical_Questions|Work_Scenarios)|import\s*\([^)]*(Technical_Questions|Work_Scenarios)/.test(source)) {
    errors.push(`${relativePath} imports protected content.`);
  }
}

const forbiddenMarkers = [
  '.NET Technical Assessment - 600 MCQs',
  'IT Support Technical Assessment - 600 MCQs',
  'firstMatchingRequiredState',
  '"correctAnswer"',
];

for (const relativePath of filesUnder('Technical_Questions').filter((file) => file.endsWith('.json'))) {
  const bank = JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
  for (const question of bank.questions ?? []) {
    forbiddenMarkers.push(question.question, question.explanation);
  }
}

for (const relativePath of filesUnder('Work_Scenarios').filter((file) => file.endsWith('.json'))) {
  const pack = JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
  for (const scenario of pack.scenarios ?? []) {
    forbiddenMarkers.push(scenario.rootCause, scenario.technicalExplanation);
    for (const node of scenario.nodes ?? []) {
      for (const choice of node.options ?? []) forbiddenMarkers.push(choice.feedback);
    }
  }
}

for (const relativePath of filesUnder('public')) {
  const normalized = relativePath.replaceAll('\\', '/');
  if (/Technical_Questions|Work_Scenarios/.test(normalized)) errors.push(`${relativePath} exposes a protected content directory.`);
}

for (const relativePath of filesUnder('dist')) {
  const normalized = relativePath.replaceAll('\\', '/');
  if (/Technical_Questions|Work_Scenarios/.test(normalized)) errors.push(`${relativePath} exposes a protected content directory.`);
  const absolutePath = path.join(root, relativePath);
  const stat = fs.statSync(absolutePath);
  if (stat.size > 5_000_000 || !/\.(js|html|css|json|txt|map)$/i.test(relativePath)) continue;
  const content = fs.readFileSync(absolutePath, 'utf8');
  for (const marker of forbiddenMarkers) {
    if (content.includes(marker)) errors.push(`${relativePath} contains protected marker ${marker}.`);
  }
}

if (errors.length > 0) {
  errors.forEach((error) => console.error(`ERROR ${error}`));
  process.exitCode = 1;
} else {
  console.log('Client boundary verified: no question banks or work-scenario graphs are imported or emitted.');
}

