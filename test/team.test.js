import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createTeam } from '../src/team.js';

function createTestTeam() {
  const dir = mkdtempSync(path.join(tmpdir(), 'huyhuyda-ai-'));
  return {
    team: createTeam(dir),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

async function remindersAt(team, now, groupIds = ['huyhuyda@g.us']) {
  const sent = [];
  await team.remind({
    now: new Date(now),
    groupsOf: async () => groupIds,
    membersOf: async () => [{ id: 'player@s.whatsapp.net' }],
    send: async (jid, message) => sent.push({ jid, message }),
  });
  return sent;
}

test('shows the default Huyhuyda match schedule', (t) => {
  const { team, cleanup } = createTestTeam();
  t.after(cleanup);

  const reply = team.command({
    jid: 'huyhuyda@g.us',
    text: '!kulamo',
    isAdmin: false,
    members: [],
    mentioned: [],
    now: new Date('2026-12-28T07:20:00Z'),
  });

  assert.match(reply.text, /isniin 18:20 Gaxsha Stadium/);
  assert.match(reply.text, /talaado 15:30 Gaxsha Stadium/);
});

test('sends the Monday reminder eight hours before kickoff only once', async (t) => {
  const { team, cleanup } = createTestTeam();
  t.after(cleanup);

  assert.equal((await remindersAt(team, '2026-12-28T07:19:00Z')).length, 0);
  const sent = await remindersAt(team, '2026-12-28T07:20:00Z');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].jid, 'huyhuyda@g.us');
  assert.match(sent[0].message.text, /18:20 Gaxsha Stadium/);
  assert.equal((await remindersAt(team, '2026-12-28T07:21:00Z')).length, 0);
});

test('sends the Tuesday reminder eight hours before kickoff', async (t) => {
  const { team, cleanup } = createTestTeam();
  t.after(cleanup);

  const sent = await remindersAt(team, '2026-12-29T04:30:00Z');
  assert.equal(sent.length, 1);
  assert.match(sent[0].message.text, /15:30 Gaxsha Stadium/);
});

test('sends default reminders to every group the bot participates in', async (t) => {
  const { team, cleanup } = createTestTeam();
  t.after(cleanup);

  const sent = await remindersAt(team, '2026-12-28T07:20:00Z', ['first@g.us', 'second@g.us']);
  assert.deepEqual(sent.map(({ jid }) => jid), ['first@g.us', 'second@g.us']);
});
