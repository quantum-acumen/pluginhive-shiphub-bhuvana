'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSources } = require('./validate-runbook');

test('repository alarm/runbook/dashboard mapping is valid', () => {
  const result = validateSources({ root: require('node:path').resolve(__dirname, '..') });
  assert.deepEqual(result.errors, []);
  assert.equal(result.alarmCount, 12);
});

test('missing alarm section fails validation', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8').replace('<a id="shiphub-alarm-backend-running-tasks-zero"></a>', '');
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  assert.match(validateSources({ root, template, runbook, dashboard }).errors.join('\n'), /runbook section #shiphub-alarm-backend-running-tasks-zero is missing/);
});

test('missing ALARM or OK action fails validation', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8').replace('AlarmActions: [!Ref ShipHubAlarmTopic]', 'AlarmActions: []');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8');
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  assert.match(validateSources({ root, template, runbook, dashboard }).errors.join('\n'), /ALARM action is missing/);
});

test('unsupported first command fails the explicit registry', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8').replace('aws ecs describe-services --cluster shiphub-day41-cluster', 'aws iam delete-user --user-name unsafe');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8');
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  assert.match(validateSources({ root, template, runbook, dashboard }).errors.join('\n'), /not in the supported-command registry/);
});

test('missing required recipe fails validation', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8').replace('### 3. Roll back the application', '### Rollback');
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  assert.match(validateSources({ root, template, runbook, dashboard }).errors.join('\n'), /Required operational recipe is missing/);
});

test('missing referenced repository script and npm script fail validation', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8');
  const runbook = `${fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8')}\n\`bash infra/aws/missing-script.sh\`\n\`npm run missing-script\`\n`;
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  const errors = validateSources({ root, template, runbook, dashboard }).errors.join('\n');
  assert.match(errors, /Referenced repository script does not exist/);
  assert.match(errors, /Referenced npm script does not exist/);
});

test('alarm description without FIRST COMMAND fails validation', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8').replace(/FIRST COMMAND: aws ecs describe-services --cluster shiphub-day41-cluster --services shiphub-backend-api --region ap-south-1/, 'inspect the service');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8');
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  assert.match(validateSources({ root, template, runbook, dashboard }).errors.join('\n'), /AlarmDescription must start with RUNBOOK and FIRST COMMAND/);
});

test('every alarm section has impact, expectation, numbered steps and recovery confirmation', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const template = fs.readFileSync(`${root}/infra/aws/deploy/cloudformation/day41/shiphub-day41.yaml`, 'utf8');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8').replace(
    '**Confirm recovery:** desired and running counts meet the approved value, readiness returns success, targets are healthy, and the alarm returns to `OK`. Do not run recovery commands during a planned teardown.',
    'Recovery checked.'
  );
  const dashboard = fs.readFileSync(`${root}/infra/aws/deploy/observability/day42/shiphub-day44-dashboard.json`, 'utf8');
  assert.match(validateSources({ root, template, runbook, dashboard }).errors.join('\n'), /ShipHub-Backend-RunningTasks-Zero: runbook section #shiphub-alarm-backend-running-tasks-zero is missing recovery confirmation/);
});

test('runbook initializes valid CloudWatch dimensions and metric time bounds', () => {
  const root = require('node:path').resolve(__dirname, '..');
  const fs = require('node:fs');
  const runbook = fs.readFileSync(`${root}/docs/RUNBOOK.md`, 'utf8');
  assert.match(runbook, /LB_DIMENSION="\$\{ALB_ARN#\*:loadbalancer\/\}"/);
  assert.match(runbook, /TARGET_GROUP_DIMENSION="\$\{TARGET_GROUP_ARN##\*:\}"/);
  const startDefinition = runbook.indexOf('export START_TIME=');
  const endDefinition = runbook.indexOf('export END_TIME=');
  const firstMetricUse = runbook.indexOf('--start-time "$START_TIME"');
  assert.ok(startDefinition >= 0 && endDefinition > startDefinition);
  assert.ok(firstMetricUse > endDefinition, 'metric range is defined before a command uses it');
});
