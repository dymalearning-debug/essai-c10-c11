import assert from 'node:assert/strict';
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { creerServeur } from '../src/serveur.ts';
import { utiliserDossier } from '../src/depot.ts';

const copie = mkdtempSync(join(tmpdir(), 'jeudi-potiron-'));
let serveur: Server;
let adresse = '';
let maintenant = '2027-01-12T19:59';

before(async () => {
  cpSync(join(import.meta.dirname, '..', 'donnees'), copie, { recursive: true });
  utiliserDossier(copie);
  serveur = creerServeur(() => maintenant);
  await new Promise<void>((resolve) => serveur.listen(0, '127.0.0.1', resolve));
  const ecoute = serveur.address();
  assert.ok(ecoute && typeof ecoute !== 'string');
  adresse = `http://127.0.0.1:${ecoute.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    serveur.close((erreur) => erreur ? reject(erreur) : resolve());
  });
  rmSync(copie, { recursive: true });
});

function lire(fichier: string): string {
  return readFileSync(join(copie, fichier), 'utf8');
}

test('une commande envoyée à 19 h 59 est enregistrée', async () => {
  maintenant = '2027-01-12T19:59';
  const reponse = await fetch(`${adresse}/familles/1/commande`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'jus=2',
  });
  assert.equal(reponse.status, 303);
  const commandes = JSON.parse(lire('commandes.json')) as {
    fam: number; jeudi: string; lignes: { produit: string; quantite: number }[];
  }[];
  assert.deepEqual(commandes.find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14')?.lignes, [
    { produit: 'jus', quantite: 2 },
  ]);
});

test('une commande envoyée à 20 h 00 est refusée sans être enregistrée', async () => {
  maintenant = '2027-01-12T20:00';
  const avant = lire('commandes.json');
  const reponse = await fetch(`${adresse}/familles/1/commande`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'jus=3',
  });
  assert.equal(reponse.status, 409);
  assert.match(await reponse.text(), /Les commandes sont closes pour cette semaine\./);
  assert.equal(lire('commandes.json'), avant);
});

test('une pause envoyée à 20 h 00 est refusée sans être enregistrée', async () => {
  maintenant = '2027-01-12T20:00';
  const avant = lire('pauses.json');
  const reponse = await fetch(`${adresse}/familles/1/pause`, { method: 'POST', redirect: 'manual' });
  assert.equal(reponse.status, 409);
  assert.match(await reponse.text(), /Les commandes sont closes pour cette semaine\./);
  assert.equal(lire('pauses.json'), avant);
});
