import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanReleaseName,
  extractTorrentLink,
  titleFromMagnet,
  carmenTorrentAdd,
} from '../src/adapters/carmen.js';
import { inferQuickAction } from '../src/intent/quick.js';
import { toolsByName } from '../src/contracts/tools.js';
import { adapters } from '../src/adapters/index.js';
import { isReadOnlyTool } from '../src/orchestrator/scrub.js';
import { pendingFromConfirmation } from '../src/orchestrator/clarifyPending.js';
import { WRITE_TOOLS, humanToolLabel, toolApp } from '../src/present/labels.js';

test('titulo limpio desde magnet y release', () => {
  const url =
    'magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=Dune.Part.Two.2024.1080p.BluRay.x264';
  assert.match(titleFromMagnet(url), /Dune/i);
  assert.match(cleanReleaseName('Blue.Beetle.2023.BDrip.XviD.Castellano'), /Blue Beetle/i);
});

test('extractTorrentLink encuentra magnet y .torrent', () => {
  assert.match(
    extractTorrentLink('mira magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=x'),
    /^magnet:/,
  );
  assert.equal(
    extractTorrentLink('https://cdn.example/film.torrent'),
    'https://cdn.example/film.torrent',
  );
});

test('quick intent: magnet → carmen_torrent_add', () => {
  const got = inferQuickAction(
    'magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=Dune.2024',
  );
  assert.equal(got?.tool, 'carmen_torrent_add');
  assert.match(got.args.url, /^magnet:/);
});

test('quick intent: estado y detect', () => {
  assert.equal(inferQuickAction('cómo van las descargas')?.tool, 'carmen_torrent_status');
  assert.equal(inferQuickAction('qué torrents hay')?.tool, 'carmen_torrent_list');
  assert.equal(inferQuickAction('está lista la web ui del torrent')?.tool, 'carmen_torrent_detect');
});

test('tools torrent registradas', () => {
  const names = [
    'carmen_torrent_detect',
    'carmen_torrent_status',
    'carmen_torrent_list',
    'carmen_torrent_add',
    'carmen_torrent_pause',
    'carmen_torrent_resume',
    'carmen_torrent_remove',
  ];
  const map = toolsByName();
  for (const name of names) {
    assert.ok(map.has(name), name);
    assert.equal(typeof adapters[name], 'function', name);
    assert.equal(toolApp(name), 'Carmen');
    assert.ok(humanToolLabel(name));
  }
  assert.equal(isReadOnlyTool('carmen_torrent_status'), true);
  assert.equal(isReadOnlyTool('carmen_torrent_add'), false);
  assert.ok(WRITE_TOOLS.has('carmen_torrent_add'));
});

test('carmen_torrent_add pide confirmación cercana', async () => {
  const result = await carmenTorrentAdd(
    {
      url: 'magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=Interstellar.2014.1080p',
    },
    { apiFetch: async () => ({}), dryRun: false },
  );
  assert.equal(result.needs_confirmation, true);
  assert.match(result.mensaje, /Interstellar|sí/i);
  assert.ok(result.title);
  const pending = pendingFromConfirmation('carmen_torrent_add', {}, result);
  assert.equal(pending.arguments.url.startsWith('magnet:'), true);
  assert.equal(pending.arguments.confirmed, false);
});

test('carmen_torrent_add dry-run tras confirmar', async () => {
  const result = await carmenTorrentAdd(
    {
      url: 'magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=Film',
      confirmed: true,
    },
    { apiFetch: async () => ({}), dryRun: true },
  );
  assert.equal(result.dry_run, true);
  assert.match(result.mensaje, /añadiría/i);
});
