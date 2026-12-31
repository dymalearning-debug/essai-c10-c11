import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { creerServeur } from '../src/serveur.ts';
import { lireCommandes, lirePauses, utiliserDossier } from '../src/depot.ts';

const copie = mkdtempSync(join(tmpdir(), 'jeudi-potiron-'));

before(() => {
  cpSync(join(import.meta.dirname, '..', 'donnees'), copie, { recursive: true });
  utiliserDossier(copie);
});

after(() => rmSync(copie, { recursive: true }));

async function avecServeur(maintenant: { valeur: string }, action: (url: string) => Promise<void>): Promise<void> {
  const serveur = creerServeur(() => maintenant.valeur);
  await new Promise<void>((resoudre) => serveur.listen(0, '127.0.0.1', resoudre));
  const adresse = serveur.address();
  assert.ok(adresse && typeof adresse !== 'string');
  try {
    await action(`http://127.0.0.1:${adresse.port}`);
  } finally {
    await new Promise<void>((resoudre, rejeter) => serveur.close((erreur) => erreur ? rejeter(erreur) : resoudre()));
  }
}

test('une commande envoyée à 19 h 59 est enregistrée', async () => {
  const maintenant = { valeur: '2027-01-12T19:59' };
  await avecServeur(maintenant, async (url) => {
    const reponse = await fetch(`${url}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ jus: '2' }),
      redirect: 'manual',
    });
    assert.equal(reponse.status, 303);
    assert.deepEqual(
      lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14')?.lignes,
      [{ produit: 'jus', quantite: 2 }],
    );
  });
});

test('une quantité négative est refusée et rien n’est enregistré', async () => {
  const maintenant = { valeur: '2027-01-12T19:59' };
  await avecServeur(maintenant, async (url) => {
    const avant = lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14');
    const reponse = await fetch(`${url}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ jus: '-3' }),
      redirect: 'manual',
    });
    assert.equal(reponse.status, 400);
    assert.deepEqual(
      lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14'),
      avant,
    );
  });
});

test('une quantité au-dessus de 20 est refusée et rien n’est enregistré', async () => {
  const maintenant = { valeur: '2027-01-12T19:59' };
  await avecServeur(maintenant, async (url) => {
    const avant = lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14');
    const reponse = await fetch(`${url}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ jus: '21' }),
      redirect: 'manual',
    });
    assert.equal(reponse.status, 400);
    assert.deepEqual(
      lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14'),
      avant,
    );
  });
});

test('la quantité 20 est acceptée et enregistrée', async () => {
  const maintenant = { valeur: '2027-01-12T19:59' };
  await avecServeur(maintenant, async (url) => {
    const reponse = await fetch(`${url}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ jus: '20' }),
      redirect: 'manual',
    });
    assert.equal(reponse.status, 303);
    assert.deepEqual(
      lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14')?.lignes,
      [{ produit: 'jus', quantite: 20 }],
    );
  });
});

test('une commande envoyée à 20 h 00 est refusée sans être enregistrée', async () => {
  const maintenant = { valeur: '2027-01-12T20:00' };
  await avecServeur(maintenant, async (url) => {
    const avant = lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14');
    const reponse = await fetch(`${url}/familles/1/commande`, {
      method: 'POST',
      body: new URLSearchParams({ jus: '2' }),
      redirect: 'manual',
    });
    assert.equal(reponse.status, 403);
    assert.match(await reponse.text(), /Les commandes sont closes pour cette semaine\. La clôture était à 20 h 00\./);
    assert.deepEqual(
      lireCommandes().find((commande) => commande.fam === 1 && commande.jeudi === '2027-01-14'),
      avant,
    );
  });
});

test('une pause envoyée à 19 h 59 est enregistrée', async () => {
  const maintenant = { valeur: '2027-01-12T19:59' };
  await avecServeur(maintenant, async (url) => {
    const reponse = await fetch(`${url}/familles/1/pause`, { method: 'POST', redirect: 'manual' });
    assert.equal(reponse.status, 303);
    assert.ok(lirePauses().some((pause) => pause.fam === 1 && pause.lundi === '2027-01-11'));
  });
});

test('une pause envoyée à 20 h 00 est refusée sans être enregistrée', async () => {
  const maintenant = { valeur: '2027-01-12T20:00' };
  await avecServeur(maintenant, async (url) => {
    const avant = lirePauses();
    const reponse = await fetch(`${url}/familles/1/pause`, { method: 'POST', redirect: 'manual' });
    assert.equal(reponse.status, 403);
    assert.match(await reponse.text(), /Les commandes sont closes pour cette semaine\. La clôture était à 20 h 00\./);
    assert.deepEqual(lirePauses(), avant);
  });
});
