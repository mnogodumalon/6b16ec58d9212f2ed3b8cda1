/**
 * Anwesenheit erfassen — 3-Schritt-Wizard.
 * Steps: 1) Termin wählen → 2) Mitglieder mit Status & Bemerkung erfassen → 3) Prüfen & speichern.
 * Reads: termine, mitglieder, anwesenheiten (Prüfung auf Doppelerfassung). Writes: anwesenheiten (mehrere je Lauf).
 * Composes: IntentWizardShell, EntitySelectStep, ListEntries, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useRef, useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { ListEntries } from '@/components/blocks/ListEntries';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup, fieldDate, refFilter } from '@/lib/journey';
import { useAnwesenheitErfassenFlow } from '@/lib/journey/flows/AnwesenheitErfassen';
import type { AnwesenheitErfassenFlow } from '@/lib/journey/flows/AnwesenheitErfassen';
import { tx } from '@/i18n';

export default function AnwesenheitErfassenPage() {
  const [step, setStep] = useState(1);
  const flowRef = useRef<AnwesenheitErfassenFlow | null>(null);

  const flow = useAnwesenheitErfassenFlow({
    steps: { termin: 1, mitglied: 2, anwesenheitsstatus: 2, bemerkung: 2 },
    items: {
      termin: r => ({
        id: r.id,
        title: fieldText(r, 'titel'),
        subtitle: [fieldDate(r, 'beginn')?.replace('T', ' '), fieldText(r, 'ort')].filter(Boolean).join(' · '),
      }),
      mitglied: r => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
        subtitle: fieldLookup(r, 'stimme')?.label,
      }),
    },
    where: {
      termin: r => fieldLookup(r, 'status')?.key !== 'abgesagt',
    },
    check: async ctx => {
      const current = flowRef.current;
      if (!current) return null;
      const entries = current.lists.anwesenheiten.entries;
      const terminId = String(current.forms.anwesenheiten.get('termin') ?? entries[0]?.values.termin ?? '');
      const memberIds = entries.map(e => String(e.values.mitglied ?? ''));
      const message = tx('Für dieses Mitglied ist bei diesem Termin die Anwesenheit schon erfasst.');
      if (new Set(memberIds).size !== memberIds.length) return message;
      if (!terminId) return null;
      const existing = await ctx.port.list('anwesenheiten', { filter: refFilter('termin', terminId) });
      const taken = new Set(existing.map(r => String(r.fields.mitglied ?? '')));
      const clash = memberIds.some(id => [...taken].some(t => t.includes(id)));
      return clash ? message : null;
    },
  });
  flowRef.current = flow;

  const form = flow.forms.anwesenheiten;
  const terminId = form.get('termin') as string | null;

  return (
    <IntentWizardShell
      title={tx('Anwesenheit erfassen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Für einen Termin festhalten, wer da war, wer entschuldigt und wer unentschuldigt fehlte.'),
        needs: [tx('Den Termin'), tx('Die Mitglieder, die du erfassen willst')],
      }}
    >
      <WizardStep label={tx('Termin')} description={tx('Für welchen Termin trägst du die Anwesenheit ein?')}>
        <EntitySelectStep
          {...flow.picks.termin.select}
          {...flow.pick('termin')}
          searchPlaceholder={tx('Titel oder Ort …')}
          emptyText={tx('Es gibt keinen Termin, der nicht abgesagt ist.')}
        />
      </WizardStep>

      <WizardStep
        label={tx('Mitglieder')}
        description={tx('Wähle ein Mitglied, setze den Status und füge es hinzu. Wiederhole das für alle.')}
        needs={['termin']}
      >
        <div className="space-y-4">
          <ListEntries list={flow.lists.anwesenheiten} addLabel={tx('Mitglied hinzufügen')}>
            <EntitySelectStep
              {...flow.picks.mitglied.select}
              {...flow.pick('mitglied')}
              searchPlaceholder={tx('Vor- oder Nachname …')}
            />
            <Bound form={form} name="anwesenheitsstatus" />
            <Bound form={form} name="bemerkung" rows={2} hint={tx('Z. B. Grund der Abwesenheit')} />
          </ListEntries>
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')} description={tx('Stimmen die Einträge? Dann speichere sie.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            whatHappensNext={
              terminId
                ? tx('Jedes Mitglied bekommt einen eigenen Anwesenheitseintrag zu diesem Termin.')
                : tx('Für jedes Mitglied wird ein Anwesenheitseintrag angelegt.')
            }
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          whatHappensNext={tx('Die Anwesenheiten sind gespeichert.')}
          next={[
            { label: tx('Weiteren Termin erfassen'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Termin absagen'), href: '#/intents/termin-absagen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
