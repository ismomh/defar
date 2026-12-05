import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as Antd } from 'antd';
import { Api } from '../api/api';
import { ClientHttp } from '../api/client';
import type { MetaPublique } from '../api/types';
import { ContexteSocle } from '../contexte';
import { SessionDEssai } from '../session/essai';
import { perteDeSession } from '../session/fournisseur';
import { REGION } from '../tests/modele';
import { Connexion } from './Connexion';

function dessinerConnexion(fournisseur = new SessionDEssai(null)) {
  const http = new ClientHttp({
    fetch: (() => Promise.resolve(new Response(JSON.stringify({ personas: { awa: { label: 'Awa Diop', login: 'A001', roles: ['agent'] } } }), { status: 200 }))) as typeof fetch,
  });
  const socle = { api: new Api(http), fournisseur, publique: { name: 'essai', label: 'Essai', auth: { mode: 'essai' }, trial: true } as unknown as MetaPublique, region: REGION };
  return render(
    <Antd>
      <QueryClientProvider client={new QueryClient()}>
        <ContexteSocle.Provider value={socle}><Connexion /></ContexteSocle.Provider>
      </QueryClientProvider>
    </Antd>,
  );
}

afterEach(() => { cleanup(); perteDeSession.survenue = false; });

describe('écran de connexion', () => {
  it("s'affiche sans avertissement à la première connexion", async () => {
    dessinerConnexion();
    expect(await screen.findByText('Awa Diop')).toBeTruthy();
    expect(screen.queryByText('Votre session a expiré')).toBeNull();
  });

  it('explique une session perdue (401), puis oublie la perte à la connexion', async () => {
    perteDeSession.survenue = true;
    const fournisseur = new SessionDEssai(null);
    dessinerConnexion(fournisseur);
    expect(screen.getByText('Votre session a expiré')).toBeTruthy();
    fireEvent.click(await screen.findByText('Awa Diop'));
    expect(fournisseur.cle()).toBe('awa');
    expect(perteDeSession.survenue).toBe(false);
  });
});
