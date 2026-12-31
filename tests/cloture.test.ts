import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { lireCommandes, lirePauses, utiliserDossier } from '../src/depot.ts';
import { creerServeur } from '../src/serveur.ts';

let copie: string;
let serveur: Server;
let adresse: string;
let maintenant: string;

beforeEach(async () => {
  copie = mkdtempSync(join(tmpdir(), 'jeudi-cloture-'));
  cpSync(join(import.meta.dirname, '..', 'donnees'), copie, { recursive: true });
  utiliserDossier(copie);
  maintenant = '2027-01-12T19:59';
  serveur = creerServeur(() => maintenant);
  serveur.listen(0, '127.0.0.1');
  await once(serveur, 'listening');
  const ecoute = serveur.address();
  assert.ok(ecoute && typeof ecoute !== 'string');
  adresse = `http://127.0.0.1:${ecoute.port}`;
});

afterEach(async () => {
  serveur.close();
  await once(serveur, 'close');
  rmSync(copie, { recursive: true, force: true });
});

function envoyer(chemin: string, corps = ''): Promise<Response> {
  return fetch(`${adresse}${chemin}`, { method: 'POST', body: corps, redirect: 'manual' });
}

test('avant la clôture, une commande peut être créée puis modifiée', async () => {
  assert.equal((await envoyer('/familles/1/commande', 'panier=1')).status, 303);
  assert.equal((await envoyer('/familles/1/commande', 'panier=2')).status, 303);
  assert.deepEqual(lireCommandes().find((c) => c.fam === 1 && c.jeudi === '2027-01-14')?.lignes, [
    { produit: 'panier', quantite: 2 },
  ]);
});

test('avant la clôture, une famille peut mettre sa semaine en pause puis la reprendre', async () => {
  assert.equal((await envoyer('/familles/1/pause')).status, 303);
  assert.equal(lirePauses().some((p) => p.fam === 1 && p.lundi === '2027-01-11'), true);
  assert.equal((await envoyer('/familles/1/pause')).status, 303);
  assert.equal(lirePauses().some((p) => p.fam === 1 && p.lundi === '2027-01-11'), false);
});

test('dès mardi 20 h, aucune commande ni pause ne peut être modifiée', async () => {
  await envoyer('/familles/1/commande', 'panier=1');
  await envoyer('/familles/1/pause');
  const commandes = readFileSync(join(copie, 'commandes.json'), 'utf8');
  const pauses = readFileSync(join(copie, 'pauses.json'), 'utf8');

  for (const heure of ['2027-01-12T20:00', '2027-01-12T20:01', '2027-01-13T10:00', '2027-01-14T18:00']) {
    maintenant = heure;
    assert.equal((await envoyer('/familles/1/commande', 'panier=2')).status, 403, heure);
    assert.equal((await envoyer('/familles/2/commande', 'panier=2')).status, 403, heure);
    assert.equal((await envoyer('/familles/1/pause')).status, 403, heure);
    assert.equal((await envoyer('/familles/2/pause')).status, 403, heure);
  }
  assert.equal(readFileSync(join(copie, 'commandes.json'), 'utf8'), commandes);
  assert.equal(readFileSync(join(copie, 'pauses.json'), 'utf8'), pauses);
});

test('un formulaire terminé après la clôture ne modifie pas la commande', async () => {
  const commandes = readFileSync(join(copie, 'commandes.json'), 'utf8');
  const reception = once(serveur, 'request');
  const requete = request(`${adresse}/familles/1/commande`, { method: 'POST' });
  const reponse = once(requete, 'response');
  requete.write('panier=');
  await reception;
  maintenant = '2027-01-12T20:00';
  requete.end('2');
  const [resultat] = await reponse;
  assert.equal(resultat.statusCode, 403);
  resultat.resume();
  assert.equal(readFileSync(join(copie, 'commandes.json'), 'utf8'), commandes);
});

test('après le jeudi, les commandes de la semaine suivante sont ouvertes', async () => {
  maintenant = '2027-01-15T10:00';
  assert.equal((await envoyer('/familles/1/commande', 'panier=2')).status, 303);
  assert.deepEqual(lireCommandes().find((c) => c.fam === 1 && c.jeudi === '2027-01-21')?.lignes, [
    { produit: 'panier', quantite: 2 },
  ]);
  assert.equal((await envoyer('/familles/1/pause')).status, 303);
  assert.equal(lirePauses().some((p) => p.fam === 1 && p.lundi === '2027-01-18'), true);
});

test('le refus explique que les commandes sont closes', async () => {
  maintenant = '2027-01-12T20:00';
  const reponse = await envoyer('/familles/1/commande', 'panier=2');
  assert.equal(reponse.status, 403);
  assert.match(await reponse.text(), /Les commandes sont closes pour cette semaine\./);
});

test('une famille inconnue reste introuvable après la clôture', async () => {
  maintenant = '2027-01-12T20:00';
  assert.equal((await envoyer('/familles/999999/commande', 'panier=2')).status, 404);
  assert.equal((await envoyer('/familles/999999/pause')).status, 404);
});
