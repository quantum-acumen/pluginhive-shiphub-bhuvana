#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ALARM_TYPES = new Set(['AWS::CloudWatch::Alarm']);
const SUPPORTED_AWS = new Set([
  'sts get-caller-identity', 'configure list',
  'cloudwatch describe-alarms', 'cloudwatch get-metric-statistics', 'cloudwatch list-metrics',
  'ecs describe-services', 'ecs describe-task-definition', 'ecs describe-tasks', 'ecs list-tasks',
  'ecs register-task-definition', 'ecs update-service', 'ecs wait',
  'elbv2 describe-load-balancers', 'elbv2 describe-target-groups', 'elbv2 describe-target-health', 'logs tail', 'rds describe-db-instances',
  'sqs get-queue-url', 'sqs get-queue-attributes', 'sqs start-message-move-task',
  'sqs list-message-move-tasks', 'sqs cancel-message-move-task', 'cloudformation describe-stacks',
  'cloudformation describe-stack-resources', 'cloudformation delete-stack', 'cloudformation wait',
  'rds create-db-snapshot', 'rds describe-db-snapshots', 'rds delete-db-instance', 'rds wait',
  'ssm get-parameter', 'ssm put-parameter',
]);
const REQUIRED_RECIPES = [
  '### 1. Start the environment', '### 2. Deploy the application',
  '### 3. Roll back the application', '### 4. Rotate one secret',
  '### 5. Tear down the environment',
];

function alarmBlocks(template) {
  const resourceStart = template.indexOf('\nResources:');
  const outputsStart = template.indexOf('\nOutputs:', resourceStart + 1);
  if (resourceStart < 0 || outputsStart < 0) return [];
  const resources = template.slice(resourceStart, outputsStart);
  const starts = [...resources.matchAll(/^  ([A-Za-z0-9]+):\s*$/gm)];
  return starts.map((entry, index) => {
    const blockStart = entry.index + entry[0].length;
    const blockEnd = starts[index + 1]?.index ?? resources.length;
    const body = resources.slice(blockStart, blockEnd);
    if (![...ALARM_TYPES].some((type) => body.includes(`Type: ${type}`))) return null;
    return { logicalName: entry[1], body };
  }).filter(Boolean);
}

function runbookSections(runbook) {
  return new Set([...runbook.matchAll(/<a\s+id="([a-z0-9-]+)"\s*><\/a>/g)].map((m) => m[1]));
}

function runbookAlarmBlocks(runbook) {
  const starts = [...runbook.matchAll(/^### <a id="([a-z0-9-]+)"><\/a>[^\n]*$/gm)];
  return starts.map((entry, index) => ({
    id: entry[1],
    body: runbook.slice(entry.index + entry[0].length, starts[index + 1]?.index ?? runbook.length),
  }));
}

function validateSources({ root = process.cwd(), template, runbook, dashboard }) {
  const errors = [];
  if (template === undefined) template = fs.readFileSync(path.join(root, 'infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml'), 'utf8');
  if (runbook === undefined) runbook = fs.readFileSync(path.join(root, 'docs/RUNBOOK.md'), 'utf8');
  if (dashboard === undefined) dashboard = fs.readFileSync(path.join(root, 'infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json'), 'utf8');
  const alarms = alarmBlocks(template);
  const sections = runbookSections(runbook);
  const sectionBodies = new Map(runbookAlarmBlocks(runbook).map(({ id, body }) => [id, body]));
  const mapped = new Set();

  if (!alarms.length) errors.push('No CloudWatch alarms found in CloudFormation Resources.');
  for (const alarm of alarms) {
    const name = alarm.body.match(/^\s+AlarmName:\s*(.+)$/m)?.[1]?.trim();
    const descriptionLine = alarm.body.match(/^\s+AlarmDescription:\s*(.+)$/m)?.[1]?.trim();
    if (!name) { errors.push(`${alarm.logicalName}: missing AlarmName.`); continue; }
    if (!descriptionLine) { errors.push(`${name}: missing AlarmDescription.`); continue; }
    const description = descriptionLine.replace(/^!Sub\s+/, '').replace(/^['"]|['"]$/g, '');
    const match = description.match(/^RUNBOOK:\s+docs\/RUNBOOK\.md#([a-z0-9-]+)\s+\|\s+FIRST COMMAND:\s+(.+)$/);
    if (!match) {
      errors.push(`${name}: AlarmDescription must start with RUNBOOK and FIRST COMMAND.`);
      continue;
    }
    const [, id, command] = match;
    if (!sections.has(id)) errors.push(`${name}: runbook section #${id} is missing.`);
    const sectionBody = sectionBodies.get(id) ?? '';
    for (const [label, pattern] of [
      ['meaning', /\*\*What it means:\*\*/],
      ['affected users', /\*\*Who is affected:\*\*/],
      ['expected behaviour', /\*\*Expected behaviour:\*\*/],
      ['first command', /\*\*First command:\*\*/],
      ['numbered recovery steps', /^\d+\.\s+/m],
      ['recovery confirmation', /\*\*Confirm recovery:\*\*/],
    ]) {
      if (!pattern.test(sectionBody)) errors.push(`${name}: runbook section #${id} is missing ${label}.`);
    }
    if (mapped.has(id)) errors.push(`${name}: duplicate runbook mapping #${id}.`);
    mapped.add(id);
    if (!/^aws\s+[a-z0-9-]+\s+[a-z0-9-]+\b/.test(command)) errors.push(`${name}: first command is not a complete AWS CLI command.`);
    const operation = command.match(/^aws\s+([a-z0-9-]+\s+[a-z0-9-]+)/)?.[1];
    if (!SUPPORTED_AWS.has(operation)) errors.push(`${name}: first command '${operation}' is not in the supported-command registry.`);
    if (!/AlarmActions:\s*\[[^\]]+\]/.test(alarm.body)) errors.push(`${name}: ALARM action is missing.`);
    if (!/OKActions:\s*\[[^\]]+\]/.test(alarm.body)) errors.push(`${name}: OK action is missing.`);
    if ((name === 'ShipHub-Carrier-Tracking-DLQ-NotEmpty' || name === 'ShipHub-Order-Tracking-DLQ-NotEmpty') && !/^\s+DeletionPolicy:\s+Retain\s*$/m.test(alarm.body)) {
      errors.push(`${name}: existing alarm import requires DeletionPolicy: Retain.`);
    }
  }

  for (const id of sections) {
    if (!mapped.has(id)) errors.push(`Runbook alarm section #${id} has no matching alarm.`);
  }
  for (const recipe of REQUIRED_RECIPES) if (!runbook.includes(recipe)) errors.push(`Required operational recipe is missing: ${recipe}`);

  for (const [, link] of runbook.matchAll(/\]\((\.\.\/[^)#]+)(?:#[^)]*)?\)/g)) {
    const target = path.resolve(root, 'docs', link);
    if (!fs.existsSync(target)) errors.push(`Runbook link target does not exist: ${link}`);
  }
  for (const match of runbook.matchAll(/\bnpm\s+run\s+([a-zA-Z0-9:_-]+)/g)) {
    const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'shiphub-backend/package.json'), 'utf8'));
    if (!packageJson.scripts?.[match[1]]) errors.push(`Referenced npm script does not exist: ${match[1]}`);
  }
  for (const [, command] of runbook.matchAll(/\baws\s+([a-z0-9-]+\s+[a-z0-9-]+)/g)) {
    if (!SUPPORTED_AWS.has(command)) errors.push(`AWS command '${command}' is not in the supported-command registry.`);
  }
  for (const [, script] of runbook.matchAll(/\b(?:bash|node)\s+((?:scripts|infra)\/[^\s`]+)/g)) {
    const target = path.resolve(root, script.replace(/[),.;]+$/, ''));
    if (!fs.existsSync(target)) errors.push(`Referenced repository script does not exist: ${script}`);
  }
  try { JSON.parse(dashboard); } catch (error) { errors.push(`Dashboard JSON is invalid: ${error.message}`); }

  return { errors, alarmCount: alarms.length, sectionCount: sections.size };
}

if (require.main === module) {
  const result = validateSources({ root: path.resolve(__dirname, '..') });
  if (result.errors.length) {
    for (const error of result.errors) console.error(`FAIL ${error}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS runbook validation: ${result.alarmCount} alarms, ${result.sectionCount} mapped sections, five recipes, dashboard JSON valid.`);
  }
}

module.exports = { validateSources, alarmBlocks, runbookSections, runbookAlarmBlocks };
