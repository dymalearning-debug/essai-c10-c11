import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { lireCommandes, lireFamilles, utiliserDossier } from '../src/depot.ts';
import { creerServeur } from '../src/serveur.ts';

let copie: string;
let serveur: Server;
let adresse: string;
let maintenant: string;
let famille: number;

beforeEach(async () => {
  copie = mkdtempSync(join(tmpdir(), 'jeudi-potiron-serveur-'));
  cpSync(join(import.meta.dirname, '..', 'donnees'), copie, { recursive: true });
  utiliserDossier(copie);
  const nguyen = lireFamilles().find((fam) => fam.nom === 'Nguyen');
  assert.ok(nguyen);
  famille = nguyen.id;
  maintenant = '2027-01-19T19:59';
  serveur = creerServeur(() => maintenant);
  serveur.listen(0, '127.0.0.1');
  await once(serveur, 'listening');
  const ecoute = serveur.address();
  assert.ok(ecoute && typeof ecoute !== 'string');
  adresse = `http://127.0.0.1:${ecoute.port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve, reject) => serveur.close((erreur) => erreur ? reject(erreur) : resolve()));
  rmSync(copie, { recursive: true });
});

test('la commande est enregistrée avant la clôture et refusée à 20 h sans modification', async () => {
  const options = { method: 'POST', body: 'jus=2', redirect: 'manual' } as const;
  const avant = await fetch(`${adresse}/familles/${famille}/commande`, options);
  assert.equal(avant.status, 303);
  assert.deepEqual(lireCommandes().find((commande) => commande.fam === famille && commande.jeudi === '2027-01-21')?.lignes, [
    { produit: 'jus', quantite: 2 },
  ]);
  const fichier = readFileSync(join(copie, 'commandes.json'), 'utf8');

  maintenant = '2027-01-19T20:00';
  const apres = await fetch(`${adresse}/familles/${famille}/commande`, options);
  assert.equal(apres.status, 403);
  assert.match(await apres.text(), /Les commandes sont closes pour cette semaine/);
  assert.equal(readFileSync(join(copie, 'commandes.json'), 'utf8'), fichier);

  maintenant = '2027-01-19T20:40';
  const modification = await fetch(`${adresse}/familles/${famille}/commande`, { ...options, body: 'jus=3' });
  assert.equal(modification.status, 403);
  assert.equal(readFileSync(join(copie, 'commandes.json'), 'utf8'), fichier);
});

test('une nouvelle pause envoyée à 20 h 00 pile est refusée sans modification', async () => {
  const fichier = readFileSync(join(copie, 'pauses.json'), 'utf8');
  maintenant = '2027-01-19T20:00';
  const reponse = await fetch(`${adresse}/familles/${famille}/pause`, { method: 'POST', redirect: 'manual' });
  assert.equal(reponse.status, 403);
  assert.match(await reponse.text(), /Les commandes sont closes pour cette semaine\. La clôture était à 20 h 00\./);
  assert.equal(readFileSync(join(copie, 'pauses.json'), 'utf8'), fichier);
});

test('la pause et la reprise sont refusées à partir de la clôture sans modification', async () => {
  const chemin = `${adresse}/familles/${famille}/pause`;
  const options = { method: 'POST', redirect: 'manual' } as const;
  const initial = readFileSync(join(copie, 'pauses.json'), 'utf8');
  const avant = await fetch(chemin, options);
  assert.equal(avant.status, 303);
  const enPause = readFileSync(join(copie, 'pauses.json'), 'utf8');
  assert.notEqual(enPause, initial);

  maintenant = '2027-01-19T20:00';
  const reprise = await fetch(chemin, options);
  assert.equal(reprise.status, 403);
  assert.match(await reprise.text(), /Les commandes sont closes pour cette semaine/);
  assert.equal(readFileSync(join(copie, 'pauses.json'), 'utf8'), enPause);

  const autre = lireFamilles().find((fam) => fam.id !== famille);
  assert.ok(autre);
  const pause = await fetch(`${adresse}/familles/${autre.id}/pause`, options);
  assert.equal(pause.status, 403);
  assert.equal(readFileSync(join(copie, 'pauses.json'), 'utf8'), enPause);
});

test('un formulaire reçu après la clôture est refusé même si son envoi a commencé avant', async () => {
  const fichier = readFileSync(join(copie, 'commandes.json'), 'utf8');
  const requeteRecue = once(serveur, 'request');
  const requete = request(`${adresse}/familles/${famille}/commande`, { method: 'POST' });
  const reponsePromise = once(requete, 'response');
  requete.flushHeaders();
  await requeteRecue;
  maintenant = '2027-01-19T20:00';
  requete.end('jus=2');
  const [reponse] = await reponsePromise;
  assert.equal(reponse.statusCode, 403);
  reponse.resume();
  assert.equal(readFileSync(join(copie, 'commandes.json'), 'utf8'), fichier);
});
