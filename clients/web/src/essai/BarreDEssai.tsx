// Barre du mode essai : visible seulement quand le serveur annonce trial. Elle se distingue de
// l'application (bandeau sombre à rayures) : persona courant, horloge de l'essai, réinitialisation
// des données, parties « à implémenter » encore absentes.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Popover, Select, Tag } from 'antd';
import { ClockCircleOutlined, ExperimentOutlined, LoadingOutlined, QuestionCircleOutlined, ReloadOutlined, ToolOutlined } from '@ant-design/icons';
import { estErreurApi } from '../api/client';
import { useApplication, useSocle } from '../contexte';
import { formaterInstantLong, lireInstant } from '../formats/dates';
import { cles, saisieEnCours } from '../outils';
import { enquete, useEnquete } from './pourquoi';
import { aCoteDuStudio } from './studio';

const USAGES: Record<string, string> = {
  validation: 'règle de validation', condition: 'condition', filter: 'filtre', approver: 'approbateurs', compute: 'calcul',
  subscription: 'réaction à un événement', api: 'opération', action: 'action',
};

/** Dans la page d'essai du Studio Web, l'en-tête choisit déjà la personne et remet les données au départ. */
const encadree = (): boolean => { try { return window.frameElement?.hasAttribute('data-essai') ?? false; } catch { return false; } };

export function BarreDEssai() {
  const { api, fournisseur, region, publique } = useSocle();
  const [aCote] = useState(() => aCoteDuStudio(publique));
  const [seule] = useState(() => !encadree());
  const { cle } = useApplication();
  const memoire = useQueryClient();
  const { modal, message } = App.useApp();
  const [instant, setInstant] = useState<string | null>(null);

  const personas = useQuery({ queryKey: cles.essai('personas'), queryFn: ({ signal }) => api.personas(signal), staleTime: Infinity });
  const manquantes = useQuery({ queryKey: cles.essai('non-implementes'), queryFn: ({ signal }) => api.nonImplementes(signal), refetchInterval: 60_000 });
  const horloge = useQuery({ queryKey: cles.essai('horloge'), queryFn: ({ signal }) => api.lireHorloge(signal), staleTime: Infinity, retry: false });
  const courant = instant ?? horloge.data?.instant ?? null;

  const toutRelire = async () => {
    await memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
    await memoire.invalidateQueries({ queryKey: cles.essai('non-implementes') });
  };
  // Ce qui dépend du jour (calendrier : « aujourd'hui ») suit l'horloge de l'essai.
  const suivreLHorloge = (nouvel: string) => memoire.setQueryData(cles.essai('horloge'), (avant: { instant: string; reelle: boolean } | undefined) => ({ reelle: avant?.reelle ?? false, instant: nouvel }));
  const signaler = (e: unknown) => { message.error(estErreurApi(e) ? e.detail : "L'action n'a pas abouti"); };
  const avance = useMutation({
    mutationFn: (duree: string) => api.avancerHorloge(duree),
    // L'avance est faite dès la réponse : la relecture des données de la page suit sans retenir le bouton.
    onSuccess: (nouvel) => { setInstant(nouvel); suivreLHorloge(nouvel); void toutRelire(); },
    onError: signaler,
  });
  const remise = useMutation({
    mutationFn: () => api.reinitialiser(),
    onSuccess: async (nouvel) => { setInstant(nouvel); suivreLHorloge(nouvel); await toutRelire(); message.success('Les données du jeu d\'essai sont rechargées'); },
    onError: signaler,
  });

  /** Une saisie non enregistrée serait perdue : on demande d'abord. */
  const avecAccord = (titre: string, action: () => void) => {
    if (!saisieEnCours.existe()) { action(); return; }
    modal.confirm({ title: titre, content: 'Votre saisie en cours n\'est pas enregistrée : elle sera perdue.', okText: 'Continuer', cancelText: 'Rester sur la page', onOk: action });
  };
  const changerDePersona = (persona: string) => {
    if (persona !== cle) avecAccord('Changer de persona ?', () => { void fournisseur.connecter({ persona }); });
  };
  const reinitialiser = () => {
    modal.confirm({
      title: 'Réinitialiser les données ?',
      content: 'Toutes les données saisies pendant l\'essai sont effacées ; le jeu d\'essai et l\'horloge reviennent à leur état de départ.',
      okText: 'Réinitialiser',
      cancelText: 'Conserver',
      okButtonProps: { danger: true },
      onOk: () => remise.mutateAsync().catch(() => undefined),
    });
  };

  const { ouvert } = useEnquete();
  const ms = courant ? lireInstant(courant) : null;
  const absentes = manquantes.data ?? [];
  return (
    <section className="df-essai" aria-label="Mode essai">
      <span className="df-essai-titre"><ExperimentOutlined /> Mode essai</span>
      {seule && !aCote ? <label className="df-essai-groupe">
        <span className="df-essai-libelle">Persona</span>
        <Select
          className="df-essai-persona"
          size="small"
          aria-label="Persona courant"
          value={cle}
          onChange={changerDePersona}
          loading={personas.isPending}
          popupMatchSelectWidth={false}
          options={Object.entries(personas.data ?? {}).map(([id, p]) => ({ value: id, label: p.label }))}
        />
      </label> : null}
      <span className="df-essai-groupe">
        <ClockCircleOutlined />
        <span className="df-essai-horloge" aria-live="polite" data-instant={courant ?? ''}>
          {ms !== null ? formaterInstantLong(courant, region.fuseau, region.langue) : 'Horloge de l\'essai'}
          {horloge.data?.reelle && instant === null ? ' (horloge réelle)' : ''}
        </span>
        {/* Indicateur d'attente dessiné ici plutôt que par la propriété loading d'Ant Design : celle-ci
            restait parfois active après la réponse, et le bouton ne répondait plus (trouvé par les scénarios). */}
        <Button size="small" onClick={() => avance.mutate('PT1H')} icon={avance.isPending && avance.variables === 'PT1H' ? <LoadingOutlined aria-hidden /> : undefined} disabled={avance.isPending} aria-busy={avance.isPending && avance.variables === 'PT1H'}>+ 1 heure</Button>
        <Button size="small" onClick={() => avance.mutate('P1D')} icon={avance.isPending && avance.variables === 'P1D' ? <LoadingOutlined aria-hidden /> : undefined} disabled={avance.isPending} aria-busy={avance.isPending && avance.variables === 'P1D'}>+ 1 jour</Button>
      </span>
      {seule ? <Button size="small" icon={<ReloadOutlined aria-hidden />} onClick={() => avecAccord('Réinitialiser les données ?', reinitialiser)} loading={remise.isPending}>Réinitialiser les données</Button> : null}
      {publique.studio ? <Button size="small" icon={<QuestionCircleOutlined aria-hidden />} type={ouvert ? 'primary' : 'default'} aria-pressed={ouvert} onClick={() => (ouvert ? enquete.fermer() : enquete.changer({ ouvert: true, vise: true, question: null }))}>Pourquoi ?</Button> : null}
      {absentes.length ? (
        <Popover
          trigger="click"
          placement="bottomRight"
          title="Parties à implémenter absentes"
          content={(
            <div className="df-essai-absentes">
              <p className="df-discret">Sans implémentation, le comportement par défaut s'applique.</p>
              <ul>
                {absentes.map((p) => (
                  <li key={p.element}>
                    <strong>{p.element}</strong> <span className="df-discret">({USAGES[p.usage] ?? p.usage})</span>
                    {p.called ? <Tag color="gold">appelée pendant l'essai</Tag> : null}
                    {p.description ? <div>{p.description}</div> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        >
          <Button size="small" icon={<ToolOutlined aria-hidden />}>{absentes.length} partie{absentes.length > 1 ? 's' : ''} à implémenter</Button>
        </Popover>
      ) : null}
    </section>
  );
}
