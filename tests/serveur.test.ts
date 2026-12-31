import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { creerServeur } from '../src/serveur.ts';
import { utiliserDossier } from '../src/depot.ts';

async function avecServeur(maintenant: string, verifier: (adresse: string, dossier: string) => Promise<void>) {
  const dossier = mkdtempSync(join(tmpdir(), 'jeudi-potiron-'));
  cpSync(join(import.meta.dirname, '..', 'donnees'), dossier, { recursive: true });
  utiliserDossier(dossier);
  const serveur = creerServeur(() => maintenant);
  await new Promise<void>((resolve) => serveur.listen(0, '127.0.0.1', resolve));
  const adresse = serveur.address();
  assert.ok(adresse && typeof adresse === 'object');
  try {
    await verifier(`http://127.0.0.1:${adresse.port}`, dossier);
  } finally {
    await new Promise<void>((resolve, reject) => {
      serveur.close((erreur) => erreur ? reject(erreur) : resolve());
    });
    rmSync(dossier, { recursive: true });
  }
}

function lireJson<T>(dossier: string, fichier: string): T {
  return JSON.parse(readFileSync(join(dossier, fichier), 'utf8')) as T;
}

test('une commande envoyée à 19 h 59 est enregistrée', async () => {
  await avecServeur('2027-01-12T19:59', async (adresse, dossier) => {
    const reponse = await fetch(`${adresse}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ panier: '2' }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      redirect: 'manual',
    });
    assert.equal(reponse.status, 303);
    const commandes = lireJson<{ fam: number; jeudi: string; lignes: { produit: string; quantite: number }[] }[]>(dossier, 'commandes.json');
    assert.deepEqual(commandes.find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14'), {
      fam: 1,
      jeudi: '2027-01-14',
      lignes: [{ produit: 'panier', quantite: 2 }],
    });
  });
});

test('une commande envoyée à 20 h 00 est refusée sans modification', async () => {
  await avecServeur('2027-01-12T20:00', async (adresse, dossier) => {
    const avant = readFileSync(join(dossier, 'commandes.json'), 'utf8');
    const reponse = await fetch(`${adresse}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ panier: '2' }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      redirect: 'manual',
    });
    assert.equal(reponse.status, 403);
    assert.match(await reponse.text(), /Les commandes sont closes depuis le mardi 12 janvier à 20 h 00\./);
    assert.equal(readFileSync(join(dossier, 'commandes.json'), 'utf8'), avant);
  });
});

test('une pause envoyée à 19 h 59 est enregistrée', async () => {
  await avecServeur('2027-01-12T19:59', async (adresse, dossier) => {
    const reponse = await fetch(`${adresse}/familles/1/pause`, { method: 'POST', redirect: 'manual' });
    assert.equal(reponse.status, 303);
    const pauses = lireJson<{ fam: number; lundi: string }[]>(dossier, 'pauses.json');
    assert.ok(pauses.some((pause) => pause.fam === 1 && pause.lundi === '2027-01-11'));
  });
});

test('une pause envoyée à 20 h 00 est refusée sans modification', async () => {
  await avecServeur('2027-01-12T20:00', async (adresse, dossier) => {
    const avant = readFileSync(join(dossier, 'pauses.json'), 'utf8');
    const reponse = await fetch(`${adresse}/familles/1/pause`, { method: 'POST', redirect: 'manual' });
    assert.equal(reponse.status, 403);
    assert.match(await reponse.text(), /Les commandes sont closes depuis le mardi 12 janvier à 20 h 00\./);
    assert.equal(readFileSync(join(dossier, 'pauses.json'), 'utf8'), avant);
  });
});
