/**
 * Termin absagen — 2-Schritt-Wizard.
 * Steps: 1) Termin auswählen (noch nicht abgesagt) → 2) Absage prüfen & bestätigen.
 * Reads: termine. Writes: termine (status=abgesagt, via useTerminAbsagenFlow).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup, fieldDate } from '@/lib/journey';
import { useTerminAbsagenFlow } from '@/lib/journey/flows/TerminAbsagen';
import { tx } from '@/i18n';

function whenOf(iso: string | null): string {
  if (!iso) return '';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
  } catch {
    return iso;
  }
}

export default function TerminAbsagenPage() {
  const [step, setStep] = useState(1);
  const flow = useTerminAbsagenFlow({
    steps: { termine: 1 },
    where: { termine: r => fieldLookup(r, 'status')?.key !== 'abgesagt' },
    items: {
      termine: r => {
        const ort = fieldText(r, 'ort');
        const beginn = whenOf(fieldDate(r, 'beginn'));
        return {
          id: r.id,
          title: fieldText(r, 'titel'),
          subtitle: [beginn, ort].filter(Boolean).join(' · '),
          status: fieldLookup(r, 'status')?.label,
        };
      },
    },
  });

  return (
    <IntentWizardShell
      title={tx('Termin absagen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Einen geplanten oder festen Termin auf abgesagt setzen.'),
        needs: [tx('Den Termin, der ausfällt')],
      }}
    >
      <WizardStep label={tx('Termin')} description={tx('Welcher Termin fällt aus?')}>
        <EntitySelectStep
          {...flow.picks.termine.select}
          {...flow.pick('termine')}
          searchPlaceholder={tx('Titel oder Ort suchen …')}
          emptyText={tx('Es gibt keinen Termin, der noch nicht abgesagt ist.')}
        />
      </WizardStep>
      <WizardStep label={tx('Prüfen')} description={tx('Schau noch einmal nach, bevor du den Termin absagst.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            confirmLabel={tx('Termin absagen')}
            items={[{ key: 'neuer_status', label: tx('Neuer Status'), value: tx('Abgesagt') }]}
            whatHappensNext={tx('Der Termin bleibt erhalten, wird aber als abgesagt markiert. Du kannst die Absage danach zurücknehmen.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          title={tx('Termin abgesagt')}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Weiteren Termin absagen'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Anwesenheit erfassen'), href: '#/intents/anwesenheit-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
